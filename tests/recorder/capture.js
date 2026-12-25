// Runs inside the legacy app's page and turns its global state into plain JSON.
//
// The legacy page replaces Array.prototype.map with a version that drops the index argument and adds
// enumerable methods to every array, so this file only uses indexed loops.
/* global $, _, assembleSVGDrawer, colorMap, config, cropData, d3, extensionSlider, genSVG, getStripParameters,
   longestStrip, makePatterns, num, patternOptions, polygonAddPattern, polygonAddPatternMetadata, polylist,
   shortestSegment, stripView, thicknessSlider, traceCanvas */
(() => {
  const list = (items, f) => {
    const out = [];
    for (let i = 0; i < items.length; i++) out.push(f(items[i], i));
    return out;
  };

  /** JSON has no Infinity or NaN, so those become strings. undefined becomes null. */
  const round = (x, digits = 6) => {
    if (x === null || x === undefined) return null;
    if (typeof x !== 'number') return x;
    if (!Number.isFinite(x)) return String(x);
    const k = 10 ** digits;
    return Math.round(x * k) / k || 0; // || 0 turns -0 into 0
  };
  const point = (p) => [round(p[0]), round(p[1])];
  /** Same order as an SVG matrix(). */
  const affine = (m) => list([m[0][0], m[1][0], m[0][1], m[1][1], m[0][2], m[1][2]], (x) => round(x));

  const edgeIndex = (edge) =>
    edge === null || edge === undefined ? null : typeof edge === 'number' ? edge : edge.index;

  const strandEnd = (end) => ({
    edge: edgeIndex(end.edge),
    proportion: round(end.proportion),
    angle: round(end.angle),
    point: point(end.coords),
    crosses: Boolean(end.intersect),
  });

  /** Crossings are the points where one section ends and the next begins. */
  const crossings = (strand) => {
    const out = [];
    const sections = strand.sections || [];
    for (let i = 0; i < sections.length - 1; i++) {
      const p = sections[i][sections[i].length - 1];
      out.push({
        point: point(p.coords),
        segment: p.segmentIdx,
        t: round(p.relative),
        other: p.otherPatternIdx,
      });
    }
    return out;
  };

  const strand = (p) => ({
    start: strandEnd(p.start),
    end: strandEnd(p.end),
    corners: list(p.internalVertices, point),
    crossings: crossings(p),
    // both ends, corners and crossings in order; the third value says whether it is a crossing
    stops: list(p.intersectedVertices || [], (v) => [
      round(v.coords[0]),
      round(v.coords[1]),
      v.intersect ? 1 : 0,
    ]),
    // outer list split at creases, inner list split at slits
    lengths: list(p.intersectedSegments || [], (segment) => list(segment, (x) => round(x))),
    template: p.customIndex === undefined ? null : p.customIndex,
  });

  /** For each edge, the strands ending on it, sorted the way tracing sees them. */
  const edgeInterface = (tile) =>
    list(tile.edges, (edge) =>
      list(edge.patterns, (p) => ({
        strand: _.indexOf(tile.patterns, p.pattern),
        proportion: round(p.proportion),
        angle: round(p.angle),
        atStart: p.atStart,
        crosses: Boolean(p.intersect),
      })),
    );

  const template = (t) => ({
    startEdge: t.startEdge,
    endEdge: t.endEdge === undefined ? null : t.endEdge,
    interval: t.patternInterval,
    span: t.patternDepth,
    startProportion: round(t.startProportion),
    endProportion: round(t.endProportion),
    symmetry: t.symmetrySpec,
    edges: t.edgesSpec,
    applicableEdges: list(t.applicableEdges, (e) => list(e, (x) => x)),
    points: list(t.points, (p) => point(num.getTranslation(p.transform))),
  });

  const motif = (tile) => {
    const params = tile.patternParams;
    if (!params) return null;
    return {
      name: patternOptions[params.index].name,
      param1: round(params.param1),
      param2: round(params.param2),
      templates: tile.customTemplate ? list(tile.customTemplate, template) : null,
    };
  };

  const detach = (tile) => _.cloneDeep(tile, (value) => (_.isElement(value) ? null : undefined));

  /**
   * Strands as the motif generator makes them now, which can differ in order from those in the file.
   * The Custom generator reads the start edge from the form. The pattern editor fills that in from the
   * first template when it opens, so this does the same.
   */
  const regenerate = (tile) => {
    if (!tile.patternParams || tile.infer) return null;
    const copy = detach(tile);
    const field = $('#patternStart');
    const before = field.val();
    const option = patternOptions[tile.patternParams.index];
    // Garden has a Custom motif with every pattern deleted, so there may be no first template.
    if (option.name === 'Custom' && copy.customTemplate.length > 0)
      field.val(copy.customTemplate[0].startEdge);
    const patterns = option.generator(copy, tile.patternParams.param1, tile.patternParams.param2);
    polygonAddPattern(copy, makePatterns(patterns));
    polygonAddPatternMetadata(copy);
    field.val(before);
    return copy;
  };

  const tileDef = (tile) => {
    const generated = regenerate(tile);
    return {
      polygonID: tile.polygonID,
      infer: Boolean(tile.infer),
      motif: motif(tile),
      vertices: list(tile.vertices, (v) => [round(v.x), round(v.y), round(v.angle)]),
      edgeLengths: list(tile.edges, (e) => round(e.length)),
      stored: list(tile.patterns, strand),
      storedInterface: edgeInterface(tile),
      regenerated: generated && list(generated.patterns, strand),
    };
  };

  /** Every join once, as [tile, edge], [tile, edge], planar. */
  const joins = (group) => {
    const position = new Map();
    list(group.tiles, (tile, t) => list(tile.edges, (edge, e) => position.set(edge.this, [t, e])));
    const out = [];
    list(group.tiles, (tile, t) =>
      list(tile.edges, (edge, e) => {
        if (!edge.joinedTo) return;
        const other = position.get(edge.joinedTo.node);
        if (!other) throw new Error(`Tile ${t} edge ${e} is joined to an edge outside its group`);
        if (t < other[0] || (t === other[0] && e < other[1])) {
          out.push({ a: [t, e], b: other, planar: Boolean(edge.joinedTo.isPlanar) });
        }
      }),
    );
    return out;
  };

  const group = (g) => ({
    transform: affine(g.transform),
    tiles: list(g.tiles, (t) => ({ polygonID: t.polygonID, transform: affine(t.transform) })),
    joins: joins(g),
  });

  /** The strands of every placed tile. Only worth recording when they can differ from the palette. */
  const placedStrands = () => list(polylist, (g) => list(g.tiles, (t) => list(t.patterns, strand)));

  const cropPoint = (p) => {
    const node = p.correspondsTo;
    const tileNode = node.classList.contains('tile') ? node : node.parentNode;
    const tile = tileNode.__data__;
    const g = _.indexOf(polylist, tileNode.parentNode.__data__);
    const where = { group: g, tile: _.indexOf(polylist[g].tiles, tile), at: [round(p.x), round(p.y)] };
    if (node === tileNode) return { kind: 'center', ...where };
    const isVertex = node.classList.contains('vertex');
    const index = _.indexOf(isVertex ? tile.vertices : tile.edges, node.__data__);
    return { kind: isVertex ? 'vertex' : 'edgeMidpoint', ...where, index };
  };

  const crop = () => ({
    enabled: $('#cropMode').bootstrapSwitch('state'),
    points: list(cropData.vertices, cropPoint),
    hull: list(cropData.hull, (p) => [round(p.x), round(p.y)]),
  });

  const settings = () => {
    const p = getStripParameters();
    return {
      thickness: round(thicknessSlider.getValue()),
      extension: round(extensionSlider.getValue()),
      outline: $('#outlineToggle').bootstrapSwitch('state'),
      stripHeight: round(p.stripHeight),
      widthFactor: round(p.widthFactor),
      interSpacing: round(p.interSpacing),
      printWidth: round(p.printWidth),
      printHeight: round(p.printHeight),
    };
  };

  const switches = () => ({
    infer: $('#patternInferSwitch').bootstrapSwitch('state'),
    nonPlanar: $('#nonPlanarSwitch').bootstrapSwitch('state'),
    cropping: $('#patternCroppingSwitch').bootstrapSwitch('state'),
  });

  /** Call before opening strip view, which changes the canvas tiles. */
  const design = () => ({
    settings: settings(),
    switches: switches(),
    canvasTransform: affine(d3.select('.display.canvas').datum().transform),
    palette: list(assembleSVGDrawer.palettePolygons, tileDef),
    groups: list(polylist, group),
    crop: crop(),
  });

  const tracedGroups = () => list(traceCanvas.selectAll('g.group')[0], (node) => node.__data__);

  /** "M1,2L3,4Z M5,6L7,8Z" becomes [[1,2,3,4],[5,6,7,8]]. */
  const outline = (d) =>
    list(
      (d || '').split('Z').filter((part) => part.trim() !== ''),
      (part) => list(part.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) || [], (x) => round(Number(x), 3)),
    );

  const strip = (s, g) => ({
    path: list(s.patternList, (p) => {
      const tile = polylist[g].tiles[p.pattern.id[0]];
      return {
        tile: p.pattern.id[0],
        strand: p.pattern.id[1],
        source: _.indexOf(tile.patterns, p.pattern.assembleCounterpart),
        reversed: Boolean(p.reverse),
      };
    }),
    closed: s.hasCycle,
    direction: s.res.direction === undefined ? null : s.res.direction,
    extendedStart: s.extendedStart,
    extendedEnd: s.extendedEnd,
    lengths: list(s.stripData, (segment) => list(segment, (x) => round(x))),
  });

  const CUT_KINDS = { '#000000': 'slit', '#ff0000': 'crease', '#0000ff': 'outline' };

  const cutTemplate = (strips, parameters) => {
    genSVG(strips, { ...parameters, selector: '#tmpSvg', resetTransform: true, forDisplay: false });
    const lines = document.querySelectorAll('#tmpSvg svg line');
    const out = list(lines, (line) => {
      const colour = /stroke:(#[0-9a-f]{6})/.exec(line.getAttribute('style'))[1];
      const at = list(['x1', 'y1', 'x2', 'y2'], (name) => round(Number(line.getAttribute(name))));
      return [CUT_KINDS[colour], ...at];
    });
    d3.select('#tmpSvg').selectAll('svg').remove();
    return out;
  };

  const colors = () =>
    list(colorMap, (c) => ({
      hex: c.color.hex,
      name: c.color.name,
      strips: list(c.strips, (s) => {
        const node = s.node;
        const groups = tracedGroups();
        return [_.findIndex(groups, (g) => _.contains(g.strips, node.__data__)), node.__data__.id];
      }),
    }));

  /** Call after opening strip view. */
  const traced = () => {
    if (!stripView.classed('active')) throw new Error('Strip view did not open');
    const groups = tracedGroups();
    const everyStrip = [];
    list(groups, (g) => list(g.strips, (s) => everyStrip.push(s.stripData)));
    const cropped = $('#cropMode').bootstrapSwitch('state') && cropData.hull.length >= 3;
    return {
      groups: list(groups, (g, i) => list(g.strips, (s) => strip(s, i))),
      longestStrip: round(longestStrip),
      shortestSegment: round(shortestSegment),
      // canvas strands after merging nearly parallel segments, one tile per definition
      merged: (() => {
        const seen = new Set();
        const out = [];
        list(polylist, (g) =>
          list(g.tiles, (t) => {
            if (seen.has(t.polygonID)) return;
            seen.add(t.polygonID);
            out.push({ polygonID: t.polygonID, strands: list(t.patterns, strand) });
          }),
        );
        return out;
      })(),
      // strands left after cropping, with the index of the strand each was cut from
      cut: cropped
        ? list(groups, (g, i) =>
            list(g.tiles, (tile, t) =>
              list(tile.patterns, (p) => ({
                source: _.indexOf(polylist[i].tiles[t].patterns, p.assembleCounterpart),
                ...strand(p),
              })),
            ),
          )
        : null,
      colors: colors(),
      cutTemplate: cutTemplate(everyStrip, getStripParameters()),
    };
  };

  const outlines = () =>
    list(tracedGroups(), (g) => list(g.strips, (s) => outline(s.this.getAttribute('d'))));

  window.recorder = {
    affine,
    colors,
    config,
    crop,
    cutTemplate,
    design,
    detach,
    edgeInterface,
    group,
    groups: () => list(polylist, group),
    joins,
    list,
    motif,
    outline,
    outlines,
    palette: () => list(assembleSVGDrawer.palettePolygons, tileDef),
    placedStrands,
    point,
    regenerate,
    round,
    settings,
    strand,
    switches,
    tileDef,
    traced,
  };
})();
