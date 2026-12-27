# Sliceform Studio

My name is Yongquan Lu ("YQ" to most people) and I am a paper artist and a software engineer at Google. Sliceform Studio (formerly Wallpaper) is a system I built with my advisor [Erik Demaine](http://erikdemaine.org) at [CSAIL](http://csail.mit.edu) to simplify the process of creating and designing sliceform paper artwork, an artform where long strips of paper are cut, folded, and slotted together to form geometric configurations. The bulk of this work was developed as part of my undergraduate computer science thesis at MIT.

The source code is available on [Github](http://github.com/yqlu/sliceformstudio).

### The Theory

For more information about the theory behind the application, please refer to [the 2015 Bridges Proceedings](http://archive.bridgesmathart.org/2015/bridges2015-367.html) or [the paper in the Journal of Symmetry](http://erikdemaine.org/papers/Sliceform_Symmetry/).

### Attributions

To the best of my knowledge, the techniques I am exploring were first developed by artists such as [Chris Palmer and Jeff Rutzky](https://www.youtube.com/watch?v=2TNUxWVgZTs), and have since been popularized by others such as [Christiane Bettens](https://www.flickr.com/photos/melisande-origami/sets/72157613125224450).

I owe the concept of the pattern editor to [Craig Kaplan](https://isohedral.ca/)'s work on [Taprats](https://archive.bridgesmathart.org/2000/bridges2000-105.html).

### Running the app locally

Sliceform Studio is a static site with no server-side code. You need [Node](https://nodejs.org) 24 or later.

Install the dependencies:
```
npm install
```

To run the site at http://localhost:4321, where changes show up at once:
```
npm run dev
```

To build it into `dist/`, and look at the result:
```
npm run build
npm run preview
```

The app itself is in `src/editor`, and everything that it knows about tiles, motifs and strips is in `src/core`. The pages are in `src/pages`, and what they share is in `src/site`. `docs/` describes how the editor behaves and is put together, the file format, how strips are drawn and how they keep their colors. `AGENTS.md` is for coding agents, and sums up the rules for working on this code.

All colors of the app and the pages are in `src/editor/theme.css`, each with a value for light mode and one for dark mode. Drawings that are files of their own, such as those of the gallery, have a few of them again in `src/editor/drawing/fileColors.ts`, and a unit test fails if the two differ.

#### Photos

The photos aren't in this repository. Without them the site still works, with empty places where they would be. If you have them, put them into `public/images` and make the sizes that the site needs:
```
npm run photos
```

If they are somewhere else, use `npm run photos -- some/folder`. The result is in `static/photos`, which git ignores too. `tools/photos/list.ts` says which photos the site uses and in which sizes.

#### Gallery

Most designs in the gallery have a photo, a drawing of their tiles and one of their strips. `npm run photos` cuts the photo and its thumbnail out of the original, and `npm run build` draws the tiles and strips from the design file, with the code of the app. So when you change a photo, a design or how the app draws, the gallery follows. To change a design from the old gallery, see "Designs" below.

To add a design:
1. Put its photo into `public/images/gallery`, as large as you have it.
2. Save the design as `static/slfm_files/gallery/<id>.slfm`. If you have it with painted strips too, save that next to it as `<id>_colored.slfm`. Then this is the one that is drawn, and that "View in app" opens.
3. Add it to `src/site/gallery/designs.ts`. `photo` is the file from the first step, and `crop` is the part of it to show, in px. A design without a file for the app has `diagrams: false`.
4. Run `npm run photos`, and commit the new `src/site/photos.json`.
5. Look at it at `/gallery.html#<id>`.

Some photos are still cut out of the pictures of the old gallery in `public/images/gallery-diagrams`, which had the photo and the drawings in one, because there is no better original. If you find one, put it into `public/images/gallery` and change `photo` and `crop`.

#### Designs

The designs of the gallery and the tilings to start with are in `static/slfm_files`. They were made in the app from 2017, and the files that it saved are in `tests/corpus`. This writes them again in the format of today:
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

### Publishing

The site is a folder of static files. It has to be at the root of a domain.

1. Run `npm run photos`. The list of photos can have changed since the last time, and a photo that is missing leaves an empty place.
2. Run `npm run build`.
3. Copy everything in `dist/` to the public folder of the server, for example with sftp. That includes `.htaccess`, which some programs hide because its name starts with a dot. If you copy the folder `_astro` first, nobody gets a new page before its files are there.

`.htaccess` is for Apache servers such as those of NearlyFreeSpeech.NET. It makes `/gallery` lead to `gallery.html`, shows the page for addresses that don't exist, and tells browsers what they can keep.

When this version replaces the old site, make sure that its `.htaccess` replaces the old one, which sent compressed copies such as `index.html.gz` instead of the pages. Then delete what is left of the old site, including those copies. Keep `images/gallery` and `images/gallery-diagrams`: the old gallery linked to the large photos in them, so other sites can have links to them too.

### The old app

The app from 2017 is still in `public/` and `build/`. Its images aren't in this repository either and belong in `public/images`. Its links to designs in the gallery need the files of `tests/corpus/gallery` in `public/slfm_files/gallery`. It can't open those in `static/slfm_files`, because the new app has saved them in its own format.

- `npm run legacy:start` runs it at http://localhost:9000 and builds it again whenever a file in `public/` changes.
- `npm run legacy:build` builds it into `www/`, and `npm run legacy:serve` shows that build.

`build/build.js` renders the templates (`public/*.jade`, using [Pug](https://pugjs.org), the new name for Jade), compiles the Less stylesheets, and bundles the scripts listed in `public/_partials/footer.jade`. `vendor/<package>/<file>` in a template refers to that file in `node_modules`. The one exception is `js-lru`, which is checked in under `public/vendor`. Its libraries are pinned to the versions that the app was written for, so `npm audit` reports old issues in them.

### Contributions

Any pull requests on Github are welcome!

### Contact

If you wish to contact me, email at: yqlu -at- sliceformstudio.com.

### License

Distributed under the MIT License.

The site contains code of npm packages, and most of their licenses ask that their text goes along with it. So `npm run build` writes `dist/licenses.txt`, with the licenses of exactly those packages that are in the site. The footer has a link to it, which leads nowhere with `npm run dev`. If a package comes without a license file, the build stops and says so. Then find its license, and put the text into `tools/licenses/<package>.txt`.
