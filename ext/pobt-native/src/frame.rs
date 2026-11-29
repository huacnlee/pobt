//! A frame POB drew: draw commands in paint order, ready for the canvas.

use std::sync::Arc;

use crate::text::Color;

#[derive(Debug, Clone, PartialEq)]
pub enum Cmd {
    /// A rectangle of colour.
    Rect { rect: [f32; 4], color: Color },
    /// Part of an image (`src` in its pixels) into `dst`.
    Image { uri: Arc<str>, src: [f32; 4], dst: [f32; 4], alpha: f32 },
    /// Part of an image mapped by an affine transform from its pixels, clipped to the quadrilateral `clip` when the
    /// mapped part would reach past it (a kite, as the tree's arcs). Without one, there is nothing to clip: a canvas
    /// clip is a layer per draw on Windows, and the tree draws thousands of these each frame.
    ImageAffine { uri: Arc<str>, src: [f32; 4], dst: [f32; 4], m: [f32; 6], clip: Option<[f32; 8]>, alpha: f32 },
    /// A filled quadrilateral of colour.
    Poly { pts: [f32; 8], color: Color },
    /// A run of text, its top-left at (`x`, `y`) and its baseline below.
    Text { x: f32, y: f32, baseline: f32, font: Arc<str>, text: Arc<str>, color: Color },
}

#[derive(Debug, Clone, PartialEq)]
pub struct Item {
    /// The viewport: drawing is offset to its corner and clipped to it.
    pub viewport: [f32; 4],
    pub cmd: Cmd,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Frame {
    pub width: f32,
    pub height: f32,
    pub clear: Color,
    pub items: Vec<Item>,
    /// Every image drawn so far. A canvas lets go of the images a drawing
    /// leaves out, so each drawing names them all first: they stay loaded
    /// when POB stops drawing one for a while.
    pub images: Arc<[Arc<str>]>,
    /// The screen rectangle of the edit box that has the keyboard focus, if
    /// one has: text typed with an input method goes there.
    pub text_input: Option<[f32; 4]>,
    /// The passive tree, when POB drew it: drawn on a canvas of its own under this one, in the tree's coordinates,
    /// which the UI pans and zooms natively. Its viewport is left empty in `items`.
    pub tree: Option<Arc<TreeLayer>>,
    /// How many of `items` POB drew under the tree (before it in paint order): they are drawn outside its viewport.
    pub under_tree: usize,
    /// Which of `items` are the tree's tooltips (its sublayers 99 and 100): drawn where the tree was, they are hidden
    /// while the UI moves the tree.
    pub tree_tips: Vec<usize>,
}

impl Frame {
    /// Whether `other` draws the same on the canvas over the tree (all but the tree's own items and transform).
    pub fn same_ui(&self, other: &Frame) -> bool {
        self.width == other.width
            && self.height == other.height
            && self.clear == other.clear
            && self.text_input == other.text_input
            && self.under_tree == other.under_tree
            && self.tree_tips == other.tree_tips
            && self.tree.as_ref().map(|t| t.viewport) == other.tree.as_ref().map(|t| t.viewport)
            && (Arc::ptr_eq(&self.images, &other.images) || self.images == other.images)
            && self.items == other.items
    }
}

/// What POB drew of the passive tree, in the tree's coordinates (screen = tree × `scale` + `offset`), and how it is
/// panned and zoomed: the classic tree's `PassiveTreeView`, between the prelude's `TreeBegin` and `TreeEnd`.
#[derive(Debug, Clone)]
pub struct TreeLayer {
    /// Where the tree is on the screen (`x, y, width, height`).
    pub viewport: [f32; 4],
    pub scale: f64,
    pub offset: [f64; 2],
    /// The tree's draw commands; the same `Arc` while they are the same.
    pub items: Arc<TreeItems>,
    /// `items.version`.
    pub version: u64,
    /// POB's `zoomLevel` (0 to 12; its zoom is 1.2 to that power), `zoomX` and `zoomY`.
    pub zoom_level: i32,
    pub zoom_x: f64,
    pub zoom_y: f64,
    /// The last native pan or zoom POB has taken (`__pobt_treePan` / `__pobt_treeZoom`).
    pub seq: u64,
    /// Whether a press on the tree reaches it: no popup, and no control (an open list) under the pointer.
    pub free: bool,
    /// Which run of POB drew it: a new one when POB restarts (its `seq` starts again).
    pub session: u64,
}

/// Two layers are the same when their transform is and their items' version.
impl PartialEq for TreeLayer {
    fn eq(&self, o: &Self) -> bool {
        self.viewport == o.viewport
            && self.scale == o.scale
            && self.offset == o.offset
            && self.version == o.version
            && self.zoom_level == o.zoom_level
            && self.zoom_x == o.zoom_x
            && self.zoom_y == o.zoom_y
            && self.seq == o.seq
            && self.free == o.free
            && self.session == o.session
    }
}

/// The tree's draw commands, in its coordinates. Text keeps its size on the screen at `scale`, the tree's scale when
/// POB drew it: it is drawn scaled by `1 / scale` from its place.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct TreeItems {
    pub items: Vec<Item>,
    pub scale: f32,
    pub version: u64,
}
