import { useEffect, useMemo, useState } from 'react';
import { mmOnPaper } from '../../core/trace/paper.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { fileColor } from '../drawing/fileColors.ts';
import { shownMode } from '../drawing/shownMode.ts';
import { zipOf } from '../files/zip.ts';
import { shownDesign } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { shownPaper } from '../tracing/shownPaper.ts';
import { stripViewOf } from '../tracing/stripView.ts';
import { objFiles } from './obj.ts';
import { type Choices, OBJ, PictureForm, Preview, pngSize, SVG } from './PictureForm.tsx';
import { partInView, sizeOf, stripPicture, wholeDesign } from './picture.ts';
import { pngOf } from './png.ts';
import { EXPORT } from './texts.ts';

/** They are there again the next time. */
let lastChoices: Choices = { shows: 'all', format: 'medium' };

function useChoices(): readonly [Choices, (change: Partial<Choices>) => void] {
  const [choices, setChoices] = useState(lastChoices);
  const choose = (change: Partial<Choices>) => {
    lastChoices = { ...choices, ...change };
    setChoices(lastChoices);
  };
  return [choices, choose];
}

/** Downloads what the canvas shows as a picture: the flat strips, or the paper in 3D. */
export const PictureDialog = () =>
  useEditor(({ mode }) => mode.kind === 'paper') ? <PaperPicture /> : <StripsPicture />;

function StripsPicture() {
  const strips = stripViewOf(useEditor(shownDesign));
  const title = useEditor((state) => state.fileName);
  const view = useEditor((state) => state.view);
  const [choices, choose] = useChoices();
  const { shows, format } = choices;
  // Like the canvas, also in dark mode. An SVG is mostly for something that has a ground of its own.
  const mode = shownMode();
  const hasGround = format !== 'svg';
  const canvasSize = currentViewport()?.size;
  const part = useMemo(
    () => (shows === 'view' && canvasSize ? partInView(view, canvasSize) : wholeDesign(strips)),
    [shows, canvasSize, view, strips],
  );
  const preview = useMemo(() => {
    if (!part) return null;
    const size = pngSize('small', sizeOf(part));
    const svg = stripPicture(strips, part, { title, size, mode, hasGround });
    return new Blob([svg], { type: 'image/svg+xml' });
  }, [strips, part, title, mode, hasGround]);
  // The button for this is off as long as there are no strips.
  if (!part) return null;
  return (
    <PictureForm
      choices={choices}
      onChoose={choose}
      part={sizeOf(part)}
      title={EXPORT.strips.title}
      own={SVG}
      preview={<Preview picture={preview} />}
      draw={async (size) =>
        size
          ? pngOf(
              stripPicture(strips, part, { title, size, mode, hasGround }),
              size,
              fileColor('canvas', mode),
            )
          : stripPicture(strips, part, { title, mode })
      }
    />
  );
}

function PaperPicture() {
  const [choices, choose] = useChoices();
  const { settings } = useEditor(shownDesign);
  // An OBJ always has everything.
  const shows = choices.format === 'obj' ? 'all' : choices.shows;
  const [preview, setPreview] = useState<Blob | null>(null);
  const part = shownPaper()?.pictureSize(shows) ?? null;
  useEffect(() => {
    let isWanted = true;
    const paper = shownPaper();
    paper?.preview(shows, pngSize('small', paper.pictureSize(shows))).then((next) => {
      if (isWanted) setPreview(next);
    });
    return () => {
      isWanted = false;
    };
  }, [shows]);
  if (!part) return null;
  return (
    <PictureForm
      choices={choices}
      onChoose={choose}
      part={part}
      title={EXPORT.paper.title}
      own={OBJ}
      preview={<Preview picture={preview} />}
      draw={async (size, name, watch) => {
        const paper = shownPaper();
        if (!paper) return null;
        if (size) return paper.picture(shows, size, watch);
        // A space would end the name of the other file in the OBJ.
        const base = name.replace(/\s+/g, '_');
        const { obj, mtl } = objFiles(paper.solids(), mmOnPaper(1, settings) / 10, `${base}.mtl`);
        return zipOf([
          { name: `${base}.obj`, text: obj },
          { name: `${base}.mtl`, text: mtl },
        ]);
      }}
    />
  );
}
