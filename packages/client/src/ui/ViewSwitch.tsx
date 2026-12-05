import { t } from '../i18n';
import { prefs, setPref } from '../prefs';
import { Segmented } from './controls';

/** 3D or 2D board. The choice is kept, so the next board opens the same way. */
export function ViewSwitch() {
  return (
    <Segmented
      label={t('opt.view.label')}
      value={prefs.value.flat ? '2d' : '3d'}
      options={[
        { value: '3d', text: '3D' },
        { value: '2d', text: '2D' },
      ]}
      onPick={(value) => setPref({ flat: value === '2d' })}
    />
  );
}
