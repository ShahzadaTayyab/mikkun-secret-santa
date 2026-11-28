import { useContext, type SVGProps } from "react";
import { MotionContext } from "./motionContext";

export function Anim(props: SVGProps<SVGAnimateElement>) {
  return useContext(MotionContext) ? <animate {...props} /> : null;
}

export function AnimT(props: SVGProps<SVGAnimateTransformElement>) {
  return useContext(MotionContext) ? <animateTransform {...props} /> : null;
}
