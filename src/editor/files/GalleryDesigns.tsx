import { useState } from 'react';
import { editorStore } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { DESIGN_GRID, DesignButton } from './DesignButton.tsx';
import {
  FEATURED_DESIGNS,
  GALLERY_CATEGORIES,
  GALLERY_DESIGNS,
  type GalleryDesign,
  galleryPictureUrl,
} from './galleryDesigns.ts';
import { loadReader } from './readDesign.ts';
import { openGalleryDesign } from './template.ts';

/**
 * As wide as there is room for. On a phone, it goes on to the side, so that what is below stays in sight. There, a part of the third
 * one can be seen, also in a dialog, so that people know that there are more.
 */
const ONE_ROW =
  '-mx-4 grid auto-cols-[minmax(9rem,1fr)] grid-flow-col gap-1 overflow-x-auto px-2 column:-mx-2 column:auto-cols-[minmax(7.25rem,1fr)] column:px-0';

interface GalleryDesignsProps {
  readonly title: string;
  /** Of the heading. The start page has no other above it, and a dialog has its title. */
  readonly level: 2 | 3;
}

/** The finished pieces of the gallery: a few, or all of them. One click opens one. */
export function GalleryDesigns({ title, level }: GalleryDesignsProps) {
  const [hasAll, setAll] = useState(false);
  const Heading = level === 2 ? 'h2' : 'h3';
  const Category = level === 2 ? 'h3' : 'h4';
  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <div>
          <Heading className={`font-semibold ${level === 2 ? 'text-heading' : ''}`}>{title}</Heading>
          <p className="text-balance text-ink-muted">Designed and assembled by Yongquan Lu.</p>
        </div>
        <Button look="quiet" onClick={() => setAll(!hasAll)}>
          {hasAll ? 'Show fewer' : `Show all ${GALLERY_DESIGNS.length}`}
        </Button>
      </div>
      {hasAll ? (
        <div className="mt-3 flex flex-col gap-4">
          {GALLERY_CATEGORIES.map(({ title: category, designs }) => (
            <section key={category}>
              <Category className="font-semibold">{category}</Category>
              <Designs designs={designs} className={`-mx-2 ${DESIGN_GRID}`} />
            </section>
          ))}
        </div>
      ) : (
        <Designs designs={FEATURED_DESIGNS} className={`mt-1 ${ONE_ROW}`} />
      )}
    </section>
  );
}

interface DesignsProps {
  readonly designs: readonly GalleryDesign[];
  readonly className: string;
}

const Designs = ({ designs, className }: DesignsProps) => (
  <ul className={className}>
    {designs.map((design) => (
      <li key={design.id}>
        <DesignButton
          name={design.title}
          pictures={{ light: galleryPictureUrl(design, 'light'), dark: galleryPictureUrl(design, 'dark') }}
          // So that the code for opening it is there by the time of the click.
          onPointerEnter={() => void loadReader()}
          onClick={() => {
            editorStore.getState().showDialog(null);
            void openGalleryDesign(design);
          }}
        />
      </li>
    ))}
  </ul>
);
