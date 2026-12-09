import { useEffect, useRef, type ReactNode } from "react";
import { AccessibilityInfo, Animated } from "react-native";
import { motion } from "../design-system/tokens";
export function ScreenTransition({ children }: { children: ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true;
    const stop = () => {
      opacity.stopAnimation();
      translateY.stopAnimation();
      opacity.setValue(1);
      translateY.setValue(0);
    };
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active) return;
        if (reduced) {
          stop();
          return;
        }
        opacity.setValue(0);
        translateY.setValue(4);
        Animated.parallel([
          Animated.timing(opacity, {
            toValue: 1,
            duration: motion.standard,
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 0,
            duration: motion.standard,
            useNativeDriver: true,
          }),
        ]).start();
      })
      .catch(() => {
        if (active) stop();
      });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (reduced) => {
        if (reduced) stop();
      },
    );
    return () => {
      active = false;
      stop();
      subscription.remove();
    };
  }, [opacity, translateY]);
  return (
    <Animated.View style={{ flex: 1, opacity, transform: [{ translateY }] }}>
      {children}
    </Animated.View>
  );
}
