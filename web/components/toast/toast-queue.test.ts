import { describe, expect, it } from 'vitest';
import { dismissToast, pushToast, type Toast } from './toast-queue';

const t = (id: string): Toast => ({ id, kind: 'info', message: id, durationMs: 6000 });

describe('toast queue', () => {
  it('appends newest last', () => {
    expect(pushToast([t('a')], t('b')).map((x) => x.id)).toEqual(['a', 'b']);
  });
  it('keeps the newest 3, dropping the oldest', () => {
    let q: Toast[] = [];
    for (const id of ['a', 'b', 'c', 'd']) q = pushToast(q, t(id));
    expect(q.map((x) => x.id)).toEqual(['b', 'c', 'd']);
  });
  it('does not mutate its input', () => {
    const q = [t('a')];
    pushToast(q, t('b'));
    expect(q).toHaveLength(1);
  });
  it('dismisses by id', () => {
    expect(dismissToast([t('a'), t('b')], 'a').map((x) => x.id)).toEqual(['b']);
  });
  it('ignores an unknown id', () => {
    const q = [t('a')];
    expect(dismissToast(q, 'zzz')).toEqual(q);
  });
});
