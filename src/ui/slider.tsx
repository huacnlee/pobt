// A value along a range, dragged 1:1: nsh/base's Slider, its track and range drawn as the ProgressBar is.
import { Slider as BaseSlider } from "nsh/base";
import { WASH } from "./motion";

export function Slider(props: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  logarithmic?: boolean;
  label: string;
  testID?: string;
}) {
  return (
    <BaseSlider
      value={props.value}
      onChange={(e) => props.onChange(e.value as number)}
      min={props.min}
      max={props.max}
      step={props.step}
      scale={props.logarithmic ? "logarithmic" : "linear"}
      accessibilityLabel={props.label}
      testID={props.testID}
      // the track takes the presses, as tall as the thumb; the rail inside it, the range and the thumb are centred on it
      trackClass="h-3.5 justify-center"
      indicatorClass="h-[3px] rounded-full bg-input"
      rangeClass="h-[3px] rounded-full bg-primary"
      thumbClass={`h-3.5 w-2 rounded-[2px] border border-background bg-primary ${WASH} focus-visible:ring-2 focus-visible:ring-ring`}
    />
  );
}
