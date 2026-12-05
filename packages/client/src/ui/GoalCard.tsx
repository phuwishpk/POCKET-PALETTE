import { GOAL_MAX, GOAL_MIN, GOAL_PRESETS, GOAL_STEP } from '@pocket-palette/core';
import { t } from '../i18n';
import { Row, Segmented, Stepper } from './controls';

/** How many points the game is played to: fine steps on the stepper, the usual choices one tap away. */
export function GoalCard({ goal, hint, onChange }: { goal: number; hint: string; onChange: (goal: number) => void }) {
  return (
    <section class="card card--raised">
      <Row label="GOAL" hint={hint}>
        <Stepper
          size="lg"
          value={goal}
          label={t('goal.label')}
          canDec={goal > GOAL_MIN}
          canInc={goal < GOAL_MAX}
          onDec={() => onChange(goal - GOAL_STEP)}
          onInc={() => onChange(goal + GOAL_STEP)}
        />
      </Row>
      <Segmented fill label={t('goal.presets')} value={goal} options={GOAL_PRESETS.map((value) => ({ value, text: String(value) }))} onPick={onChange} />
    </section>
  );
}
