import { wishesIn } from '../../../core/optimize/relation.ts';
import { useEditor } from '../../store/editorStore.ts';

/** What screen readers say about the drawing while lines are adjusted, and which keys work on it. */
export function AdjustTexts() {
  const tiles = useEditor(({ design }) => design.groups.reduce((sum, group) => sum + group.tiles.length, 0));
  const relations = useEditor(({ design, adjusting }) => wishesIn(design, adjusting.relations).length);
  return (
    <div className="sr-only">
      <p id="canvas-summary">
        {`Lines of ${tiles} ${tiles === 1 ? 'tile' : 'tiles'}, ${relations} ${relations === 1 ? 'constraint' : 'constraints'} between them`}
      </p>
      <p id="canvas-help">
        G goes to a line, the arrow keys go to the lines around it, and Enter picks it. With two lines, the
        list beside the canvas says what they can have in common. E goes to the points and ends of picked
        lines. There, Enter says whether a point may move, and the arrow keys make the line shorter or longer.
        Escape lets go of everything, and then leads back to the tiles.
      </p>
    </div>
  );
}
