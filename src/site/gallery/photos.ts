import type { PhotoName } from '../photos.ts';
import type { Design } from './designs.ts';

// These stop the build if there is no such photo.

export const largePhoto = ({ id }: Design) => `gallery/${id}` as PhotoName;
/** A square from the middle of the large one. */
export const thumbnail = ({ id }: Design) => `gallery-thumbs/${id}` as PhotoName;
