import { useEffect, useState } from "react";
import { useUserXP } from "@/hooks/useGamification";
import { getDailyGoal, setDailyGoal, xpEarnedToday } from "@/lib/todayCompletion";

/** Today's points against the learner's own daily goal, kept on this device. */
export function useDailyGoal() {
  const { data: xp } = useUserXP();
  const [goal, setGoal] = useState(() => getDailyGoal());

  // Today and the Learn page both show it, so one changing it updates the other.
  useEffect(() => {
    const onChange = () => setGoal(getDailyGoal());
    window.addEventListener("today:goal-changed", onChange);
    return () => window.removeEventListener("today:goal-changed", onChange);
  }, []);

  return { xpToday: xpEarnedToday(xp), goal, setGoal: setDailyGoal };
}
