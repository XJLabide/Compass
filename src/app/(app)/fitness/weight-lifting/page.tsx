"use client";

import FitnessTabs from "@/components/fitness/FitnessTabs";
import WorkoutPage from "../../workout/page";

/**
 * Curated Weight Lifting Hub (`/fitness/weight-lifting`).
 * Wraps the full strength rotation logger with consistent Fitness navigation.
 */
export default function CuratedWeightLiftingPage() {
  return (
    <div>
      <FitnessTabs active="strength" />
      <WorkoutPage />
    </div>
  );
}
