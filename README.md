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

Note that the photos aren't in this repository. Without them, the site works, with empty places where they would be. If you have them, run `npm run photos` before `npm run build`, see [tools/README.md](tools/README.md).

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

Reference [tools/README.md](tools/README.md) for how to add new designs to the gallery and generate the static assets (photos, drawings, screenshots) used by the website.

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
