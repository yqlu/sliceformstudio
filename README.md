# Sliceform Studio

My name is Yongquan Lu ("YQ" to most people) and I am a paper artist currently studying mathematics and computer science at MIT. Sliceform Studio (formerly Wallpaper) is a system I built with my advisor [Erik Demaine](http://erikdemaine.org) at [CSAIL](http://csail.mit.edu) to simplify the process of creating and designing sliceform paper artwork, an artform where long strips of paper are cut, folded, and slotted together to form geometric configurations.

The source code is available on [Github](http://github.com/yqlu/sliceformstudio).

### The Theory

For more information about the theory behind the application, please refer to [the 2015 Bridges Proceedings](http://archive.bridgesmathart.org/2015/bridges2015-367.html) or [the paper in the Journal of Symmetry](http://erikdemaine.org/papers/Sliceform_Symmetry/).

### Attributions

To the best of my knowledge, the techniques I am exploring were first developed by artists such as [Chris Palmer and Jeff Rutzky](https://www.youtube.com/watch?v=2TNUxWVgZTs), and have since been popularized by others such as [Christiane Bettens](https://www.flickr.com/photos/melisande-origami/sets/72157613125224450).

I owe the concept of the pattern editor to [Craig Kaplan](http://www.cgl.uwaterloo.ca/~csk/)'s work on [Taprats](http://www.cgl.uwaterloo.ca/~csk/washington/taprats).

### Running the app locally

Sliceform Studio is a static site with no server-side code. You need [Node](https://nodejs.org) 24 or later.

Install the dependencies:

```
npm install
```

To run the app at http://localhost:9000, rebuilding whenever a file in `public/` changes (refresh the page to see the change):

```
npm run legacy:start
```

To build the static website into `www/`, minified and ready to upload:

```
npm run legacy:build
```

To check that build locally, use `npm run legacy:serve`. The site uses absolute URLs, so it has to be served from the root of a domain and does not work when opened as a file.

#### Images

The git repo excludes images, so on a fresh checkout the pictures are missing and the build prints a warning. The app itself still works. To get the pictures back, put these where they used to be and build again:

- `public/images/`. The JPEGs in `gallery-thumbs`, `starter`, `index-steps`, `docs` and `tutorial` are combined into sprite sheets.
- `public/slfm_files/gallery/`, which holds the designs behind the "View in app" links in the gallery.

#### How the build works

`build/build.js` renders the templates (`public/*.jade`, using [Pug](https://pugjs.org), the new name for Jade), compiles the Less stylesheets, and bundles the scripts listed in `public/_partials/footer.jade`. Third-party libraries come from npm: `vendor/<package>/<file>` in a template refers to that file in `node_modules`. The one exception is `js-lru`, which is checked in under `public/vendor` because later versions dropped the API used here.

The libraries are pinned to the versions the app was written for, so `npm audit` reports old issues in them.

### Contributions

Any pull requests on Github are welcome!

### Contact

If you wish to contact me, email at: yqlu -at- sliceformstudio.com.

### License

Distributed under the MIT License.
