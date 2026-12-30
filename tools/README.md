# Scripts for the gallery and the docs

You only need these to change what the pages show, and not to work on the app. Each script lists its options at the top of its file.

## Photos

The photos aren't in this repository. If you have them, put them into `photos`, and run `npm run photos` to make the sizes that the site needs. `tools/photos/list.ts` says which photos it uses.

## Adding a design to the gallery

1. Put its photo into `photos/gallery`, as large as you have it.
2. Save the design as `static/slfm_files/gallery/<id>.slfm`. If you have it with painted strips too, save that next to it as `<id>_colored.slfm`. Then the gallery shows this one.
3. Add it to `src/site/gallery/designs.ts`. `crop` is the part of the photo to show, in px. Without a design file, set `diagrams: false`. With one, add it to `src/editor/files/galleryDesigns.ts` too, so that the app offers it.
4. Run `npm run photos`, and commit the new `src/site/photos.json`.
5. Look at it at `/gallery.html#<id>`.

## Drawings that lie on a photo

`npm run overlays` draws the strips of a design exactly where the paper is in its photo, and makes a page in `overlays` to compare the two. To add a design, which has to be painted:

1. Add it to `tools/overlays/list.ts` without `places`, and run the script. It makes a photo and a drawing, each with a grid.
2. Find four places in both by eye, such as the middles of stars. Put them into `places`, and run it again.

If it finds only few edges, the design is probably turned, so its lines lie on strips of another color.

`node tools/overlays/render.ts` draws Cathedral in 3D as the camera of its photo saw the paper, for the home page. Run it again when paper or marble look different in the app. It needs a graphics card, and has the camera and the colors of the paper from the photo in it.

## Designs in a new file format

When the format changes, `npm run designs` writes the designs of the site again, from the files in `tests/corpus`. See `docs/file-format.md`. Don't save a changed design under the name of one of these, or the next format puts the old one back.

## Pictures and clips of the app

```
npx playwright install chromium ffmpeg
npm run pictures
```

This takes all scenes in `tools/pictures/scenes`, in light and in dark mode. To add one, write its scene, run the script, and show it with `<Picture name="docs/strips" alt="..." />` or `<Clip>`. Then look at it in both modes, because the script can't tell whether it shows the right thing. Those in 3D are a bit different with another graphics card, and a clip in 3D is different each time. Text in the pictures has the font of the system that they are taken on.

## Pictures for links on other sites

`src/site/previews.ts` lists what chats and other sites show next to a link, one picture for each page. `npm run pictures -- previews` takes those of the app, and `npm run photos` makes the others. Links to a page without one only have a title.
