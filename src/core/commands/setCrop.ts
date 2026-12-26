import { err, type GroupId, ok, type Result } from '../brand.ts';
import { polygonAround } from '../geometry/hull.ts';
import type { Polygon } from '../geometry/polygon.ts';
import type { Crop, Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { sameData } from '../model/sameData.ts';
import { replaceGroup } from './changeGroup.ts';
import type { CommandError } from './command.ts';

/** The crop gets the convex polygon around the corners. null takes it away. */
export function setCrop(design: Design, id: GroupId, crop: Crop | null): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasGroup(id)) return err({ kind: 'notFound' });
  const group = index.group(id);
  const corners = crop && polygonAround(crop.corners);
  if (crop && !corners) return err({ kind: 'noCropArea' });
  if (crop?.isOn && index.links(id).length > 0) return err({ kind: 'croppedAndLinked' });
  const next = crop && corners && { corners, isOn: crop.isOn };
  return ok(isSame(group.crop, next) ? design : replaceGroup(design, id, [{ ...group, crop: next }]));
}

const isSame = (a: Crop | null, b: Crop | null): boolean =>
  a && b ? a.isOn === b.isOn && isSamePolygon(a.corners, b.corners) : a === b;

/** Whichever corner is listed first. */
function isSamePolygon(a: Polygon<'group'>, b: Polygon<'group'>): boolean {
  const from = b.findIndex((corner) => sameData(corner, a[0]));
  return from >= 0 && sameData(a, [...b.slice(from), ...b.slice(0, from)]);
}
