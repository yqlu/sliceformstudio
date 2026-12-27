<img src="static/favicon.svg" alt="" width="88">

# Sliceform Studio

My name is Yongquan Lu ("YQ" to most people) and I am a software engineer by day and paper artist in my spare time. Sliceform Studio is a system I built with my advisor [Erik Demaine](http://erikdemaine.org) at [CSAIL](http://csail.mit.edu) to simplify the process of creating and designing sliceform paper artwork, an artform where long strips of paper are cut, folded, and slotted together to form geometric configurations. The bulk of this work was developed as part of my undergraduate computer science thesis at MIT.

For more information about the theory, see:

- our [2015 paper in the Journal of Symmetry](http://erikdemaine.org/papers/Sliceform_Symmetry/)
- our [Bridges 2015](https://archive.bridgesmathart.org/2015/bridges2015-367.html) and [Bridges 2016](https://archive.bridgesmathart.org/2016/bridges2016-371.html) papers

This app is hosted at [www.sliceformstudio.com](https://www.sliceformstudio.com) and the source code is available on [Github](http://github.com/yqlu/sliceformstudio).

### Running the app locally

You need [Node](https://nodejs.org) 24 or later. Install the dependencies once, and start the site:

```
npm install
npm run dev
```

It is at http://localhost:4321, and the app itself at http://localhost:4321/app.html. Changes to the code show up at once.

### Building

This builds the site into `dist/`, and shows the result at the same address:

```
npm run build
npm run preview
```

The result is a folder of static files. There is no server-side code.

### Publishing

Copy everything in `dist/` to the public folder of a web server, for example with sftp. The site has to be at the root of a domain.

Note that the photos aren't in this repository. Without them, the site works, with empty places where they would be. If you have them, run `npm run photos` before `npm run build`, see "Photos" below.

### Testing

This checks the types, runs the linter and all unit tests, and takes about a minute:

```
npm run check
```

`npm run typecheck`, `npm run lint` and `npm test` are the single parts.

The browser tests need a build and a browser:

```
npx playwright install chromium
npm run build
npm run test:e2e -- --project chromium
```

`--project firefox` uses the Firefox that is installed on your computer.

### The code

| Folder                  | What                                                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `src/editor`            | The app, in React                                                                                                                 |
| `src/core`              | Everything that it knows about tiles, motifs and strips                                                                           |
| `src/pages`, `src/site` | The pages around it, in Astro                                                                                                     |
| `docs`                  | How the editor behaves and is put together, exact positions, the file format, how strips are drawn and how they keep their colors |
| `tests`                 | Unit tests, browser tests, and the designs that they use                                                                          |

`AGENTS.md` is for coding agents, and sums up the rules for working on this code.

All colors of the app and the pages are in `src/editor/theme.css`, each with a value for light mode and one for dark mode. Drawings that are files of their own, such as those of the gallery, have a few of them again in `src/editor/drawing/fileColors.ts`, and a unit test fails if the two differ.

### Attributions

To the best of my knowledge, the techniques I am exploring were first developed by artists such as [Chris Palmer and Jeff Rutzky](https://www.youtube.com/watch?v=2TNUxWVgZTs), and have since been popularized by others such as [Christiane Bettens](https://www.flickr.com/photos/melisande-origami/sets/72157613125224450).

I owe the concept of the pattern editor to [Craig Kaplan](https://isohedral.ca/)'s work on [Taprats](https://archive.bridgesmathart.org/2000/bridges2000-105.html).

### Contributions

Any pull requests on Github are welcome!

### Maintaining the gallery and the docs

You only need this to change what the pages show, and not to work on the app.

#### Photos

The photos aren't in this repository. Without them the site still works, with empty places where they would be. If you have them, put them into `photos` and make the sizes that the site needs:

```
npm run photos
```

If they are somewhere else, use `npm run photos -- some/folder`. The result is in `static/photos`, which git ignores too. `tools/photos/list.ts` says which photos the site uses and in which sizes.

#### Gallery

Most designs in the gallery have a photo, a drawing of their tiles and one of their strips. `npm run photos` cuts the photo and its thumbnail out of the original, and `npm run build` draws the tiles and strips from the design file, with the code of the app. So when you change a photo, a design or how the app draws, the gallery follows. To change a design that is there already, see "Designs" below.

To add a design:

1. Put its photo into `photos/gallery`, as large as you have it.
2. Save the design as `static/slfm_files/gallery/<id>.slfm`. If you have it with painted strips too, save that next to it as `<id>_colored.slfm`. Then this is the one that is drawn, and that "View in app" opens.
3. Add it to `src/site/gallery/designs.ts`. `photo` is the file from the first step, and `crop` is the part of it to show, in px. A design without a file for the app has `diagrams: false`.
4. Run `npm run photos`, and commit the new `src/site/photos.json`.
5. Look at it at `/gallery.html#<id>`.

#### Drawings that lie on a photo

The home page has a photo of Royalty that turns into a drawing of the same strips, exactly where the paper is. This makes such a drawing from a photo and its design:

```
npm run overlays
```

`npm run overlays -- undergrowth` makes only that one, and with a folder after the name, it takes the photos from there. The result is in `overlays`, which git ignores because the photos are in it: the drawing as `<id>.svg`, and `<id>.html`, a page of its own with the photo, the drawing and the line between them. Open it in a browser to see how well they fit.

To add one:

1. Add it to `tools/overlays/list.ts`, without `places`. The design has to be in the gallery, and painted. `papers` says which color the paper of each painted color has in the photo.
2. Run the script. It makes a picture of the photo and one of the design, both with a grid.
3. Find four places in both, such as the middles of stars, and put them into `places`. By eye is enough.
4. Run it again. It finds the upper edges of the paper by itself, and says how many px the drawing is away from them.

If it finds only few of the edges, the pattern probably has to be turned: then the lines lie on strips, but on those of another color. It works best with photos from the side, where people see how high the paper is. The piece has to lie flat, or almost. The site only changes when you copy a drawing to it. Royalty's is `src/site/home/royalty-strips.svg`.

#### Designs

The designs of the gallery and the tilings to start with are in `static/slfm_files`. They were first saved in the pre-1.0 file schema, and those files are in `tests/corpus`. This writes them again in the current 1.0 schema:

```
npm run designs
```

It only has to run when the format of the files changes. `docs/file-format.md` says when that is.

So don't save a changed design under the name of one of these: the next format would put the old one back. `npm test` fails if there is one, and the script names it and leaves it alone. Give it another name instead, for example `<id>_colored.slfm` if the gallery has none of that name yet. Or take the old file out of the list in `tools/designs/converted.ts`. Then the design is one of your own, and `docs/file-format.md` says what to do with those when the format changes.

#### Pictures of the app

The pictures and clips of the app are taken by a script, so that they can be taken again when the app changes. Every scene is taken twice, in light and in dark mode, and the pages show the one that fits:

```
npx playwright install chromium ffmpeg
npm run pictures
```

`npm run pictures -- docs` takes only those of the docs, and `npm run pictures -- docs/strips` a single scene, as `docs/strips.avif` and `docs/strips-dark.avif`. With `docs/strips-dark` it is only the dark one. The scenes are in `tools/pictures/scenes`. Each says what is open, what happens, and which part of the window to take. To add one, add its scene, run the script, and show it with `<Picture name="docs/strips" alt="..." />`, or `<Clip>` if it is a clip. Both find the dark one by its name. Then look at both, because the script can't tell whether they show the right thing.

All of them take about two and a half minutes. A picture that nothing has changed in comes out as exactly the same file, so git only shows those that look different. If you only change dark colors, those are the dark ones. If the app has changed so much that a scene can't find something any more, the script says which one, and still takes all others. The text in the pictures has the font of the system that they are taken on.

Everything the scenes need is in this repository: they open designs of the gallery, start from a tiling and do what a person would do, or build a design in `tools/pictures/designs.ts`.

### Comparing with the previous version

The app was rebuilt from scratch in December 2026. To compare something with the version before, run that one from an older commit, in a folder of its own:

```
git worktree add ../sliceformstudio-2017 8157b6c
cd ../sliceformstudio-2017
npm install
npm run legacy:start
```

It is at http://localhost:9000. The small pictures of the tilings to start with are missing, because they aren't in this repository. It can open the designs in `tests/corpus`, but not the files that the current version saves.

### License

Distributed under the MIT License.

The site contains code of npm packages, and most of their licenses ask that their text goes along with it. So `npm run build` writes `dist/licenses.txt`, with the licenses of exactly those packages that are in the site. The footer has a link to it, which leads nowhere with `npm run dev`. If a package comes without a license file, the build stops and says so. Then find its license, and put the text into `tools/licenses/<package>.txt`.
