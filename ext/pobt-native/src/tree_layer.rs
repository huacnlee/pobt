//! The classic passive tree on a canvas of its own: what POB draws of it, taken into the tree's coordinates
//! ([`to_tree`]), and its pan and zoom, which the UI moves natively while the pointer drags or the wheel turns
//! ([`TreeInput`]) and hands back to POB when they stop. POB's own frames take 24 to 28 ms; the tree's canvas is panned
//! and zoomed by animated values, which NSH composites from its tiles at the display's rate.
//!
//! The pan and zoom are POB's (`PassiveTreeView`'s `zoomLevel`, `zoomX`, `zoomY`, a [`View`]), and so are the rules
//! they move by: a drag starts past 5 px, the pan is clamped to two thirds of the viewport times the zoom, the wheel
//! zooms by 1.2 a notch about the pointer between levels 0 and 12. So what the UI shows is what POB shows once it has
//! taken the change, and nothing moves when it reports it.

use std::{
    sync::{Arc, atomic::Ordering},
    time::Instant,
};

use crate::{
    frame::{Cmd, Item, TreeLayer},
    host::{Input, Shared},
};

/// POB's highest zoom level (`PassiveTreeView:Zoom` keeps it in 0 to 12).
pub const MAX_LEVEL: i32 = 12;
/// How far a trackpad scrolls, in points, for a level of POB's zoom: as the new tree's (1.2× per 90 px).
pub const PIXELS_PER_LEVEL: f32 = 90.0;

/// How far the pointer goes, in points, before a press on the tree is a drag (POB's: more than 5).
pub const DRAG_PX: f32 = 5.0;

/// POB's zoom at `level`.
pub fn zoom_of(level: i32) -> f64 {
    1.2f64.powi(level)
}

/// POB's view of the tree: `zoomLevel`, `zoomX`, `zoomY` (the tree's centre from the viewport's, in points).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct View {
    pub level: i32,
    pub x: f64,
    pub y: f64,
}

/// Where the tree is, and its scale at zoom 1 (`min(width, height) / tree.size`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Geometry {
    pub viewport: [f32; 4],
    pub base: f64,
}

impl Geometry {
    pub fn contains(&self, x: f32, y: f32) -> bool {
        let [vx, vy, w, h] = self.viewport;
        x >= vx && x < vx + w && y >= vy && y < vy + h
    }
}

/// The tree canvas's animated values: its content (the tree's coordinates) is translated by the pan, in points from
/// the viewport's corner, and scaled by the zoom.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Slots {
    pub pan_x: f32,
    pub pan_y: f32,
    pub zoom: f32,
}

impl View {
    /// As `PassiveTreeView:Draw` clamps it: the pan within two thirds of the viewport times the zoom.
    pub fn clamped(self, g: &Geometry) -> View {
        let c = zoom_of(self.level) * 2.0 / 3.0;
        let (w, h) = (g.viewport[2] as f64, g.viewport[3] as f64);
        View { x: self.x.max(-w * c).min(w * c), y: self.y.max(-h * c).min(h * c), ..self }
    }

    /// As `PassiveTreeView:Zoom(by, viewPort)` with the pointer at `cursor`: the point of the tree under it stays.
    pub fn zoomed(self, by: i32, cursor: (f64, f64), g: &Geometry) -> View {
        let level = (self.level + by).clamp(0, MAX_LEVEL);
        let factor = zoom_of(level) / zoom_of(self.level);
        let [vx, vy, w, h] = g.viewport.map(f64::from);
        let (rx, ry) = (cursor.0 - vx - w / 2.0, cursor.1 - vy - h / 2.0);
        View { level, x: rx + (self.x - rx) * factor, y: ry + (self.y - ry) * factor }
    }

    /// The tree canvas's pan and zoom for this view: POB's `offset = zoomX + viewPort.x + viewPort.width / 2`, from the
    /// viewport's corner, and its `scale`.
    pub fn slots(self, g: &Geometry) -> Slots {
        Slots {
            pan_x: (self.x + g.viewport[2] as f64 / 2.0) as f32,
            pan_y: (self.y + g.viewport[3] as f64 / 2.0) as f32,
            zoom: (g.base * zoom_of(self.level)) as f32,
        }
    }
}

// ===========
// Coordinates
// ===========

/// `cmd`, drawn on the screen in a viewport whose corner is `origin`, in the tree's coordinates:
/// `tree = (screen - offset) / scale`. Text keeps its place and its size on the screen: it is drawn scaled by the
/// inverse of `scale` ([`crate::frame::TreeItems::scale`]).
pub fn to_tree(cmd: &Cmd, origin: [f32; 2], scale: f64, offset: [f64; 2]) -> Cmd {
    let inv = 1.0 / scale;
    let x = |v: f32| ((v as f64 + origin[0] as f64 - offset[0]) * inv) as f32;
    let y = |v: f32| ((v as f64 + origin[1] as f64 - offset[1]) * inv) as f32;
    let len = |v: f32| (v as f64 * inv) as f32;
    let pts = |p: &[f32; 8]| [x(p[0]), y(p[1]), x(p[2]), y(p[3]), x(p[4]), y(p[5]), x(p[6]), y(p[7])];
    match cmd {
        Cmd::Rect { rect, color } => Cmd::Rect { rect: [x(rect[0]), y(rect[1]), len(rect[2]), len(rect[3])], color: *color },
        Cmd::Image { uri, src, dst, alpha } => Cmd::Image {
            uri: uri.clone(),
            src: *src,
            dst: [x(dst[0]), y(dst[1]), len(dst[2]), len(dst[3])],
            alpha: *alpha,
        },
        Cmd::ImageAffine { uri, src, dst, m, clip, alpha } => Cmd::ImageAffine {
            uri: uri.clone(),
            src: *src,
            dst: *dst,
            m: [len(m[0]), len(m[1]), len(m[2]), len(m[3]), x(m[4]), y(m[5])],
            clip: clip.as_ref().map(pts),
            alpha: *alpha,
        },
        Cmd::Poly { pts: p, color } => Cmd::Poly { pts: pts(p), color: *color },
        Cmd::Text { x: tx, y: ty, baseline, font, text, color } => Cmd::Text {
            x: x(*tx),
            y: y(*ty),
            baseline: *baseline,
            font: font.clone(),
            text: text.clone(),
            color: *color,
        },
    }
}

/// Whether two lists of the tree's items draw the same: the same commands, their places within a twentieth of a unit
/// of the tree (a hundredth of a point at the closest zoom), their transforms' factors within 1e-4 of each other.
/// POB places the tree's items on the screen, and the screen back in the tree gives what it gave by a rounding: a pan
/// leaves the items as they were.
pub fn same_items(a: &[Item], b: &[Item]) -> bool {
    const PLACE: f32 = 0.05;
    let near = |a: &[f32], b: &[f32]| a.iter().zip(b).all(|(a, b)| (a - b).abs() <= PLACE);
    let factor = |a: &[f32], b: &[f32]| a.iter().zip(b).all(|(a, b)| (a - b).abs() <= 1e-4 * a.abs().max(b.abs()).max(1.0));
    a.len() == b.len()
        && a.iter().zip(b).all(|(a, b)| match (&a.cmd, &b.cmd) {
            (Cmd::Rect { rect: r1, color: c1 }, Cmd::Rect { rect: r2, color: c2 }) => c1 == c2 && near(r1, r2),
            (Cmd::Image { uri: u1, src: s1, dst: d1, alpha: a1 }, Cmd::Image { uri: u2, src: s2, dst: d2, alpha: a2 }) => {
                u1 == u2 && s1 == s2 && a1 == a2 && near(d1, d2)
            }
            (
                Cmd::ImageAffine { uri: u1, src: s1, dst: d1, m: m1, clip: k1, alpha: a1 },
                Cmd::ImageAffine { uri: u2, src: s2, dst: d2, m: m2, clip: k2, alpha: a2 },
            ) => {
                u1 == u2
                    && s1 == s2
                    && d1 == d2
                    && a1 == a2
                    && factor(&m1[..4], &m2[..4])
                    && near(&m1[4..], &m2[4..])
                    && match (k1, k2) {
                        (Some(k1), Some(k2)) => near(k1, k2),
                        (None, None) => true,
                        _ => false,
                    }
            }
            (Cmd::Poly { pts: p1, color: c1 }, Cmd::Poly { pts: p2, color: c2 }) => c1 == c2 && near(p1, p2),
            (
                Cmd::Text { x: x1, y: y1, baseline: b1, font: f1, text: t1, color: c1 },
                Cmd::Text { x: x2, y: y2, baseline: b2, font: f2, text: t2, color: c2 },
            ) => f1 == f2 && t1 == t2 && c1 == c2 && b1 == b2 && near(&[*x1, *y1], &[*x2, *y2]),
            _ => false,
        })
}

// =====
// Input
// =====

/// How the tree canvas's animated values change: at once (a drag, POB's own change), or animated (the wheel).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Move {
    Set(Slots),
    Animate(Slots),
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Gesture {
    Idle,
    /// The left button went down on the tree at `at`: POB has not been told yet.
    Pressed { at: (f32, f32), double: bool },
    /// Past [`DRAG_PX`]: the tree follows the pointer natively from `start`, POB's view when it began.
    Dragging { last: (f32, f32), start: View },
    /// The wheel turned `by` levels with the pointer at `cursor` (in POB's whole points) from `start`.
    Wheel { cursor: (i32, i32), start: View, by: i32 },
}

/// The pointer on the tree, in the UI: presses, drags and the wheel over the tree are taken here rather than sent to
/// POB as they come. A press that does not move past [`DRAG_PX`] reaches POB as a click when the button goes up; a
/// drag pans the tree natively and is handed to POB (`__pobt_treePan`) when the button goes up; the wheel zooms
/// natively and is handed to POB (`__pobt_treeZoom`) when it stops ([`Self::settle`]). Until POB reports it took
/// them (the frame's [`TreeLayer::seq`]), what is shown is the native view, and POB's pointer stays where it was, so
/// its hover follows the view it draws. Everything else (POB's own zooms: keys, Ctrl-click, a search's jump; a new
/// tree) shows as POB reports it.
pub struct TreeInput {
    shared: Arc<Shared>,
    geometry: Option<Geometry>,
    free: bool,
    pob: Option<View>,
    view: Option<View>,
    gesture: Gesture,
    /// The pan or zoom handed to POB that it has yet to report: cleared by a frame that reports it, or by a new
    /// session of POB's (it restarted), never by time, so a slow frame of POB's cannot make the view snap back.
    pending: Option<u64>,
    session: Option<u64>,
    seq: u64,
    pointer: Option<(f32, f32)>,
    shown: Option<Slots>,
    out: Option<Move>,
    /// A trackpad's scroll not yet a whole level ([`PIXELS_PER_LEVEL`]), down positive: dropped when the scroll turns
    /// back or the wheel settles.
    wheel_px: f32,
}

impl TreeInput {
    pub fn new(shared: Arc<Shared>) -> Self {
        Self {
            shared,
            geometry: None,
            free: false,
            pob: None,
            view: None,
            gesture: Gesture::Idle,
            pending: None,
            session: None,
            seq: 0,
            pointer: None,
            shown: None,
            out: None,
            wheel_px: 0.0,
        }
    }

    /// How the canvas's values are to change after the last call, if they are.
    pub fn take_move(&mut self) -> Option<Move> {
        self.out.take()
    }

    /// What the tree shows now, relative to POB's view: the pan's change in points, and the zoom's factor.
    pub fn relative(&self) -> Option<(f64, f64, f64)> {
        let (view, pob) = (self.view?, self.pob?);
        Some((view.x - pob.x, view.y - pob.y, zoom_of(view.level - pob.level)))
    }

    /// The canvas's values for what the tree shows now.
    pub fn slots(&self) -> Option<Slots> {
        Some(self.view?.slots(self.geometry.as_ref()?))
    }

    /// What the tree shows now, in POB's terms.
    pub fn view(&self) -> Option<View> {
        self.view
    }

    /// Whether the pointer is the tree's: a press, a drag or a wheel is going on, or POB has not taken one yet.
    pub fn holding(&self) -> bool {
        self.gesture != Gesture::Idle || self.pending.is_some()
    }

    pub fn dragging(&self) -> bool {
        matches!(self.gesture, Gesture::Dragging { .. })
    }

    /// POB drew a frame, with the tree or without.
    pub fn frame(&mut self, tree: Option<&TreeLayer>) {
        let Some(t) = tree else {
            if self.geometry.is_some() {
                *self = Self { pointer: self.pointer, seq: self.seq, ..Self::new(self.shared.clone()) };
                self.release_pointer();
            }
            return;
        };
        let g = Geometry { viewport: t.viewport, base: t.scale / zoom_of(t.zoom_level) };
        let pob = View { level: t.zoom_level, x: t.zoom_x, y: t.zoom_y };
        let moved = self.geometry.is_none_or(|old| old.viewport != g.viewport);
        self.geometry = Some(g);
        self.free = t.free;
        self.pob = Some(pob);
        if self.session != Some(t.session) {
            self.session = Some(t.session);
            self.pending = None;
        }
        if self.pending.is_some_and(|seq| t.seq >= seq) {
            self.pending = None;
        }
        if self.gesture == Gesture::Idle && self.pending.is_none() || self.view.is_none() {
            self.view = Some(pob);
            self.show(Move::Set);
        } else if moved {
            // The viewport moved under a native pan or zoom: it goes on from where it is.
            self.show(Move::Set);
        }
        self.release_pointer();
    }

    /// The pointer moved (or a button changed) at `x`, `y`: POB's pointer follows it unless the tree holds it.
    pub fn pointer(&mut self, x: f32, y: f32) {
        self.pointer = Some((x, y));
        match self.gesture {
            Gesture::Pressed { at, .. } => {
                if (x - at.0).abs() > DRAG_PX || (y - at.1).abs() > DRAG_PX {
                    if let Some(start) = self.view {
                        self.gesture = Gesture::Dragging { last: at, start };
                        self.drag_to(x, y);
                    }
                }
            }
            Gesture::Dragging { .. } => self.drag_to(x, y),
            _ => {}
        }
        self.release_pointer();
    }

    /// The left button went down at `x`, `y`: whether the tree takes it (it is over the tree, and nothing of POB's is
    /// over it there). If not, it is POB's as before.
    pub fn press(&mut self, x: f32, y: f32, double: bool) -> bool {
        // The wheel's zoom goes to POB first: the press (taken, or POB's) comes after it, on the view it shows.
        self.settle();
        self.pointer = Some((x, y));
        let over = self.geometry.is_some_and(|g| g.contains(x, y));
        if !over || !self.free || self.view.is_none() || self.gesture != Gesture::Idle {
            // POB's press, where it is, even while POB has yet to take a pan.
            *self.shared.cursor.lock().unwrap() = (x, y);
            return false;
        }
        *self.shared.cursor.lock().unwrap() = (x, y);
        self.gesture = Gesture::Pressed { at: (x, y), double };
        true
    }

    /// The right button went down at `x`, `y` (POB's): the wheel's zoom goes to POB first, and POB's pointer to where
    /// the button went down, on the view it shows.
    pub fn context(&mut self, x: f32, y: f32) {
        self.settle();
        self.pointer = Some((x, y));
        *self.shared.cursor.lock().unwrap() = (x, y);
    }

    /// The pointer was taken away (the responder terminated): a press is dropped, a drag handed to POB as it is.
    pub fn cancel(&mut self) {
        match self.gesture {
            Gesture::Pressed { .. } => self.gesture = Gesture::Idle,
            Gesture::Dragging { start, .. } => {
                self.gesture = Gesture::Idle;
                if let Some(view) = self.view {
                    let (dx, dy) = (view.x - start.x, view.y - start.y);
                    if dx != 0.0 || dy != 0.0 {
                        self.hand_over(format!("__pobt_treePan({dx}, {dy}, {})", self.seq + 1));
                    }
                }
            }
            Gesture::Wheel { .. } => self.settle(),
            Gesture::Idle => {}
        }
        self.release_pointer();
    }

    /// Whether the tree's tooltips (drawn by POB at where the tree was) are hidden: while the tree moves natively and
    /// until POB has taken the move.
    pub fn hides_tips(&self) -> bool {
        self.holding()
    }

    /// The left button went up at `x`, `y`: whether the press was the tree's.
    pub fn release(&mut self, x: f32, y: f32) -> bool {
        self.pointer(x, y);
        let taken = match self.gesture {
            Gesture::Pressed { at, double } => {
                self.gesture = Gesture::Idle;
                // A click, as POB would have had it: down and up where the button went down.
                let s = &self.shared;
                *s.cursor.lock().unwrap() = at;
                s.set_key("LEFTBUTTON", true);
                s.send(Input::KeyDown("LEFTBUTTON".into(), double));
                s.set_key("LEFTBUTTON", false);
                s.send(Input::KeyUp("LEFTBUTTON".into()));
                s.poke.store(true, Ordering::SeqCst);
                true
            }
            Gesture::Dragging { start, .. } => {
                self.gesture = Gesture::Idle;
                if let Some(view) = self.view {
                    let (dx, dy) = (view.x - start.x, view.y - start.y);
                    if dx != 0.0 || dy != 0.0 {
                        self.hand_over(format!("__pobt_treePan({dx}, {dy}, {})", self.seq + 1));
                    }
                }
                true
            }
            _ => false,
        };
        self.release_pointer();
        taken
    }

    /// The wheel turned `notches` (up, zooming in, is positive) at `x`, `y`, with Shift down or not (3 levels a
    /// notch, as POB's): whether the tree takes it.
    pub fn wheel(&mut self, x: f32, y: f32, notches: i32, shift: bool) -> bool {
        self.pointer = Some((x, y));
        let Some(g) = self.geometry.filter(|g| g.contains(x, y)) else { return false };
        if !self.free || self.view.is_none() {
            return false;
        }
        let cursor = (x.round() as i32, y.round() as i32);
        match self.gesture {
            Gesture::Pressed { .. } | Gesture::Dragging { .. } => return true,
            Gesture::Wheel { cursor: c, .. } if c != cursor => self.settle(),
            _ => {}
        }
        let (start, by) = match self.gesture {
            Gesture::Wheel { start, by, .. } => (start, by),
            _ => (self.view.unwrap(), 0),
        };
        let by = (start.level + by + notches * if shift { 3 } else { 1 }).clamp(0, MAX_LEVEL) - start.level;
        self.gesture = Gesture::Wheel { cursor, start, by };
        self.view = Some(start.zoomed(by, (cursor.0 as f64, cursor.1 as f64), &g).clamped(&g));
        self.show(Move::Animate);
        true
    }

    /// A trackpad scrolled `dy` points (down, zooming out, is positive) at `x`, `y`: a level for every
    /// [`PIXELS_PER_LEVEL`] it goes one way, the rest kept for the next. Whether the tree takes it.
    pub fn wheel_pixels(&mut self, x: f32, y: f32, dy: f32, shift: bool) -> bool {
        self.pointer = Some((x, y));
        if !self.free || self.view.is_none() || !self.geometry.is_some_and(|g| g.contains(x, y)) {
            return false;
        }
        match self.gesture {
            Gesture::Pressed { .. } | Gesture::Dragging { .. } => return true,
            // Moved to another point: what went before goes to POB, and the scroll starts afresh.
            Gesture::Wheel { cursor, .. } if cursor != (x.round() as i32, y.round() as i32) => self.settle(),
            _ => {}
        }
        if self.wheel_px * dy < 0.0 {
            self.wheel_px = 0.0;
        }
        self.wheel_px += dy;
        let levels = (self.wheel_px / PIXELS_PER_LEVEL).trunc();
        self.wheel_px -= levels * PIXELS_PER_LEVEL;
        if levels != 0.0 {
            self.wheel(x, y, -(levels as i32), shift);
        }
        true
    }

    /// The wheel has stopped: its zoom goes to POB.
    pub fn settle(&mut self) {
        self.wheel_px = 0.0;
        if let Gesture::Wheel { cursor, start, by } = self.gesture {
            self.gesture = Gesture::Idle;
            if by != 0 {
                let level = start.level + by;
                self.hand_over(format!("__pobt_treeZoom({level}, {}, {}, {})", cursor.0, cursor.1, self.seq + 1));
            }
        }
        self.release_pointer();
    }

    /// Hands a pan or zoom to POB as the Lua `code`, numbered the next in turn.
    fn hand_over(&mut self, code: String) {
        self.seq += 1;
        self.pending = Some(self.seq);
        self.shared.run_lua.lock().unwrap().push(code);
        *self.shared.last_input.lock().unwrap() = Instant::now();
        self.shared.poke.store(true, Ordering::SeqCst);
    }

    fn drag_to(&mut self, x: f32, y: f32) {
        let (Gesture::Dragging { last, start }, Some(g), Some(view)) = (self.gesture, self.geometry, self.view) else {
            return;
        };
        self.gesture = Gesture::Dragging { last: (x, y), start };
        let moved = View { x: view.x + (x - last.0) as f64, y: view.y + (y - last.1) as f64, ..view };
        self.view = Some(moved.clamped(&g));
        self.show(Move::Set);
    }

    fn show(&mut self, how: fn(Slots) -> Move) {
        let Some(slots) = self.slots() else { return };
        if self.shown != Some(slots) {
            self.shown = Some(slots);
            self.out = Some(how(slots));
        }
    }

    /// POB's pointer back to the pointer, once the tree does not hold it.
    fn release_pointer(&mut self) {
        if let (false, Some(p)) = (self.holding(), self.pointer) {
            *self.shared.cursor.lock().unwrap() = p;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::frame::TreeItems;

    const G: Geometry = Geometry { viewport: [300.0, 50.0, 1200.0, 800.0], base: 800.0 / 20000.0 };

    fn layer(view: View, seq: u64) -> TreeLayer {
        let scale = G.base * zoom_of(view.level);
        TreeLayer {
            viewport: G.viewport,
            scale,
            offset: [view.x + 300.0 + 600.0, view.y + 50.0 + 400.0],
            items: Arc::new(TreeItems::default()),
            version: 0,
            zoom_level: view.level,
            zoom_x: view.x,
            zoom_y: view.y,
            seq,
            free: true,
            session: 1,
        }
    }

    fn lua(s: &Shared) -> Vec<String> {
        std::mem::take(&mut *s.run_lua.lock().unwrap())
    }

    #[test]
    fn tree_coordinates_map_back_to_the_screen() {
        let (scale, offset) = (0.25, [700.0, 420.0]);
        let image = Cmd::Image { uri: "a".into(), src: [0.0; 4], dst: [710.0, 400.0, 20.0, 10.0], alpha: 1.0 };
        let Cmd::Image { dst, .. } = to_tree(&image, [0.0, 0.0], scale, offset) else { panic!() };
        assert_eq!(dst, [40.0, -80.0, 80.0, 40.0]);
        // In a viewport: its corner first.
        let Cmd::Image { dst, .. } = to_tree(&image, [10.0, 20.0], scale, offset) else { panic!() };
        assert_eq!(dst, [80.0, 0.0, 80.0, 40.0]);
        // An affine image: the pixel (2, 3) lands where it did, back through the tree's scale.
        let m = [0.5, 0.1, -0.2, 0.7, 705.0, 430.0];
        let affine = Cmd::ImageAffine { uri: "a".into(), src: [0.0; 4], dst: [0.0; 4], m, clip: None, alpha: 1.0 };
        let Cmd::ImageAffine { m: t, .. } = to_tree(&affine, [0.0, 0.0], scale, offset) else { panic!() };
        let (px, py) = (2.0f32, 3.0f32);
        let screen = (m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]);
        let tree = (t[0] * px + t[2] * py + t[4], t[1] * px + t[3] * py + t[5]);
        assert!((tree.0 as f64 * scale + offset[0] - screen.0 as f64).abs() < 1e-3);
        assert!((tree.1 as f64 * scale + offset[1] - screen.1 as f64).abs() < 1e-3);
    }

    #[test]
    fn a_pan_leaves_the_items_the_same() {
        let item = |x: f32| Item {
            viewport: [0.0; 4],
            cmd: Cmd::Image { uri: "a".into(), src: [0.0, 0.0, 4.0, 4.0], dst: [x, 5.0, 10.0, 10.0], alpha: 1.0 },
        };
        assert!(same_items(&[item(1000.0)], &[item(1000.01)]));
        assert!(!same_items(&[item(1000.0)], &[item(1001.0)]));
        assert!(!same_items(&[item(1000.0)], &[]));
    }

    #[test]
    fn pob_zoom_keeps_the_point_under_the_pointer() {
        let v = View { level: 3, x: 40.0, y: -25.0 };
        let cursor = (1000.0, 300.0);
        let tree_at = |v: View| {
            let s = v.slots(&G);
            ((cursor.0 - 300.0 - s.pan_x as f64) / s.zoom as f64, (cursor.1 - 50.0 - s.pan_y as f64) / s.zoom as f64)
        };
        let z = v.zoomed(2, cursor, &G);
        assert_eq!(z.level, 5);
        let (a, b) = (tree_at(v), tree_at(z));
        assert!((a.0 - b.0).abs() < 0.1 && (a.1 - b.1).abs() < 0.1, "{a:?} {b:?}");
        assert_eq!(v.zoomed(20, cursor, &G).level, MAX_LEVEL);
        assert_eq!(v.zoomed(-20, cursor, &G).level, 0);
        let far = View { level: 0, x: 5000.0, y: -5000.0 }.clamped(&G);
        assert_eq!(far.x, 800.0);
        assert!((far.y + 800.0 * 2.0 / 3.0).abs() < 1e-9);
    }

    #[test]
    fn a_short_press_reaches_pob_as_a_click() {
        let s = Shared::new();
        let (tx, rx) = std::sync::mpsc::channel();
        *s.input.lock().unwrap() = Some(tx);
        let mut t = TreeInput::new(s.clone());
        t.frame(Some(&layer(View { level: 3, x: 0.0, y: 0.0 }, 0)));
        assert!(t.press(500.0, 300.0, false));
        assert!(rx.try_recv().is_err(), "POB is not told of the press yet");
        t.pointer(503.0, 302.0);
        assert!(!t.dragging());
        assert_eq!(*s.cursor.lock().unwrap(), (500.0, 300.0));
        assert!(t.release(503.0, 302.0));
        let got: Vec<String> = rx.try_iter().map(|i| format!("{i:?}")).collect();
        assert_eq!(got, ["KeyDown(\"LEFTBUTTON\", false)", "KeyUp(\"LEFTBUTTON\")"]);
        assert_eq!(*s.cursor.lock().unwrap(), (503.0, 302.0));
        assert!(lua(&s).is_empty());
        // Outside the tree, or with something of POB's over it: POB's.
        assert!(!t.press(100.0, 300.0, false));
        let mut busy = layer(View { level: 3, x: 0.0, y: 0.0 }, 0);
        busy.free = false;
        t.frame(Some(&busy));
        assert!(!t.press(500.0, 300.0, false));
    }

    #[test]
    fn a_drag_pans_natively_then_hands_over() {
        let s = Shared::new();
        let mut t = TreeInput::new(s.clone());
        let pob = View { level: 3, x: 10.0, y: 20.0 };
        t.frame(Some(&layer(pob, 0)));
        let shown = t.slots().unwrap();
        t.take_move();
        assert!(t.press(500.0, 300.0, false));
        t.pointer(560.0, 290.0);
        assert!(t.dragging());
        assert_eq!(t.take_move(), Some(Move::Set(Slots { pan_x: shown.pan_x + 60.0, pan_y: shown.pan_y - 10.0, ..shown })));
        // POB draws on meanwhile, its view as it was: the drag stays.
        t.frame(Some(&layer(pob, 0)));
        assert_eq!(t.take_move(), None);
        t.pointer(620.0, 260.0);
        assert!(t.release(620.0, 260.0));
        t.take_move();
        assert_eq!(lua(&s), ["__pobt_treePan(120, -40, 1)"]);
        assert_eq!(*s.cursor.lock().unwrap(), (500.0, 300.0), "POB's pointer waits for POB to take the pan");
        // A frame from before POB took it changes nothing; the one after shows the same.
        t.frame(Some(&layer(pob, 0)));
        assert_eq!(t.relative(), Some((120.0, -40.0, 1.0)));
        t.frame(Some(&layer(View { level: 3, x: 130.0, y: -20.0 }, 1)));
        assert_eq!(t.relative(), Some((0.0, 0.0, 1.0)));
        assert_eq!(t.take_move(), None, "nothing moves when POB reports it");
        assert_eq!(*s.cursor.lock().unwrap(), (620.0, 260.0));
    }

    #[test]
    fn the_wheel_zooms_natively_within_pobs_levels() {
        let s = Shared::new();
        let mut t = TreeInput::new(s.clone());
        let pob = View { level: 11, x: 0.0, y: 0.0 };
        t.frame(Some(&layer(pob, 0)));
        t.take_move();
        assert!(t.wheel(700.4, 300.0, 1, false));
        assert!(matches!(t.take_move(), Some(Move::Animate(_))));
        assert!(t.wheel(700.4, 300.0, 3, false));
        let target = t.view().unwrap();
        assert_eq!(target.level, 12);
        assert_eq!(target, pob.zoomed(1, (700.0, 300.0), &G).clamped(&G));
        t.settle();
        assert_eq!(lua(&s), ["__pobt_treeZoom(12, 700, 300, 1)"]);
        t.frame(Some(&layer(target, 1)));
        assert_eq!(t.take_move(), None);
        // At 12 already: nothing to hand over.
        assert!(t.wheel(700.0, 300.0, 3, false));
        t.settle();
        assert!(lua(&s).is_empty());
        assert_eq!(t.relative(), Some((0.0, 0.0, 1.0)));
    }

    #[test]
    fn trackpad_wheel_accumulates_to_levels() {
        let s = Shared::new();
        let mut t = TreeInput::new(s.clone());
        let pob = View { level: 3, x: 0.0, y: 0.0 };
        t.frame(Some(&layer(pob, 0)));
        t.take_move();
        // 10 × 20 px up: 200 px, two full 90 px steps in, 20 px kept.
        for _ in 0..10 {
            assert!(t.wheel_pixels(700.0, 300.0, -20.0, false));
        }
        assert_eq!(t.view().unwrap().level, 5);
        // 70 px more crosses the next level with the 20 kept.
        assert!(t.wheel_pixels(700.0, 300.0, -70.0, false));
        assert_eq!(t.view().unwrap().level, 6);
        // A reversal starts afresh: 80 px down is not a level, 10 more is.
        assert!(t.wheel_pixels(700.0, 300.0, -80.0, false));
        assert!(t.wheel_pixels(700.0, 300.0, 80.0, false));
        assert_eq!(t.view().unwrap().level, 6);
        assert!(t.wheel_pixels(700.0, 300.0, 10.0, false));
        assert_eq!(t.view().unwrap().level, 5);
        // One hand-over when it settles, with the final level; the settle drops the remainder.
        assert!(t.wheel_pixels(700.0, 300.0, 60.0, false));
        t.settle();
        assert_eq!(lua(&s), ["__pobt_treeZoom(5, 700, 300, 1)"]);
        let at5 = t.view().unwrap();
        t.take_move();
        t.frame(Some(&layer(at5, 1)));
        assert_eq!(t.take_move(), None, "POB's write-back matches the picture");
        assert!(t.wheel_pixels(700.0, 300.0, 60.0, false));
        assert_eq!(t.view().unwrap().level, 5);
        t.settle();
        assert!(lua(&s).is_empty());
        // At 12, more scrolling in stays at 12.
        for _ in 0..40 {
            assert!(t.wheel_pixels(700.0, 300.0, -90.0, false));
        }
        assert_eq!(t.view().unwrap().level, MAX_LEVEL);
        assert!(t.wheel_pixels(700.0, 300.0, -500.0, false));
        assert_eq!(t.view().unwrap().level, MAX_LEVEL);
        t.settle();
        assert_eq!(lua(&s), ["__pobt_treeZoom(12, 700, 300, 2)"]);
        // Off the tree: POB's.
        assert!(!t.wheel_pixels(100.0, 300.0, -90.0, false));
    }

    #[test]
    fn a_press_after_the_wheel_hands_the_zoom_over_first() {
        let s = Shared::new();
        let (tx, rx) = std::sync::mpsc::channel();
        *s.input.lock().unwrap() = Some(tx);
        let mut t = TreeInput::new(s.clone());
        t.frame(Some(&layer(View { level: 3, x: 0.0, y: 0.0 }, 0)));
        assert!(t.wheel(700.0, 300.0, 1, false));
        assert!(t.hides_tips());
        // Before the wheel settles: the zoom to POB now, the press the tree's, its click after the zoom.
        assert!(t.press(900.0, 500.0, false));
        assert_eq!(lua(&s), ["__pobt_treeZoom(4, 700, 300, 1)"]);
        assert!(t.release(900.0, 500.0));
        assert_eq!(rx.try_iter().count(), 2);
        assert_eq!(*s.cursor.lock().unwrap(), (900.0, 500.0), "POB's pointer at the click, on the zoomed view");
        // A right click in the wheel's settle time: the zoom first, POB's pointer where it went down.
        assert!(t.wheel(700.0, 300.0, 1, false));
        t.context(800.0, 400.0);
        assert_eq!(lua(&s), ["__pobt_treeZoom(5, 700, 300, 2)"]);
        assert_eq!(*s.cursor.lock().unwrap(), (800.0, 400.0));
    }

    #[test]
    fn a_hand_over_waits_for_pob_however_long_but_not_across_a_restart() {
        let s = Shared::new();
        let mut t = TreeInput::new(s.clone());
        let pob = View { level: 3, x: 0.0, y: 0.0 };
        t.frame(Some(&layer(pob, 0)));
        assert!(t.press(500.0, 300.0, false));
        t.pointer(560.0, 300.0);
        assert!(t.release(560.0, 300.0));
        std::thread::sleep(std::time::Duration::from_millis(20));
        for _ in 0..3 {
            t.frame(Some(&layer(pob, 0)));
        }
        assert!(t.hides_tips());
        assert_eq!(t.relative(), Some((60.0, 0.0, 1.0)), "a slow POB: the view stays");
        // POB restarted: its view is the view.
        let mut restarted = layer(pob, 0);
        restarted.session = 2;
        t.frame(Some(&restarted));
        assert!(!t.holding());
        assert_eq!(t.relative(), Some((0.0, 0.0, 1.0)));
    }

    #[test]
    fn a_lost_release_ends_the_drag() {
        let s = Shared::new();
        let mut t = TreeInput::new(s.clone());
        t.frame(Some(&layer(View { level: 3, x: 0.0, y: 0.0 }, 0)));
        assert!(t.press(500.0, 300.0, false));
        t.pointer(530.0, 300.0);
        t.cancel();
        assert!(!t.dragging());
        assert_eq!(lua(&s), ["__pobt_treePan(30, 0, 1)"]);
        assert!(t.press(500.0, 300.0, false));
        t.cancel();
        assert!(lua(&s).is_empty(), "a cancelled press is no click");
        t.frame(Some(&layer(View { level: 3, x: 30.0, y: 0.0 }, 1)));
        assert!(!t.holding());
    }

    #[test]
    fn pob_s_own_zoom_shows_at_once() {
        let s = Shared::new();
        let mut t = TreeInput::new(s);
        t.frame(Some(&layer(View { level: 3, x: 0.0, y: 0.0 }, 0)));
        t.take_move();
        let keyed = View { level: 5, x: 7.0, y: 9.0 };
        t.frame(Some(&layer(keyed, 0)));
        assert_eq!(t.take_move(), Some(Move::Set(keyed.slots(&G))));
        t.frame(None);
        assert_eq!(t.slots(), None);
    }
}
