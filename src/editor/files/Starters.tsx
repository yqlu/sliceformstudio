import { editorStore } from '../store/editorStore.ts';
import { DESIGN_GRID, DesignButton } from './DesignButton.tsx';
import { openFromSite } from './openFromSite.ts';
import { loadReader } from './readDesign.ts';
import { replaceDesign } from './replaceDesign.ts';
import { STARTER_CATEGORIES, type Starter, starterPictureUrl, starterUrl } from './starters.ts';

function start(starter: Starter): void {
  const { showDialog, open } = editorStore.getState();
  const { name } = starter;
  showDialog(null);
  void openFromSite(name, starterUrl(starter), (design) => replaceDesign(() => open(design, name)));
}

/** All tilings to start with. One click opens one. */
export const Starters = () => (
  <div className="flex flex-col gap-6">
    {STARTER_CATEGORIES.map(({ title, text, starters }) => (
      <section key={title}>
        <h3 className="font-semibold">{title}</h3>
        <p className="text-ink-muted">{text}</p>
        <ul className={`-mx-2 mt-1 ${DESIGN_GRID}`}>
          {starters.map((starter) => (
            <li key={starter.file}>
              <DesignButton
                name={starter.name}
                pictures={{
                  light: starterPictureUrl(starter, 'light'),
                  dark: starterPictureUrl(starter, 'dark'),
                }}
                // So that the code for opening it is there by the time of the click.
                onPointerEnter={() => void loadReader()}
                onClick={() => start(starter)}
              />
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);
