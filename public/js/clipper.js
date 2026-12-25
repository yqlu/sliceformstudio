// Wrapper around ClipperLib (http://www.angusj.com/delphi/clipper.php),
// for working with arrays of {x, y} points

var JSClipper = {};

// ClipperLib works on integers, so coordinates are scaled up by this factor
JSClipper.precision = 6;
JSClipper.scale = Math.pow(10, JSClipper.precision);

JSClipper.scaleUp = function(paths) {
	var i, j, k, l, len, len1, out, p, path;
	out = new Array(paths.length);
	if (paths.length) {
		for (i = k = 0, len = paths.length; k < len; i = ++k) {
			path = paths[i];
			out[i] = new Array(path.length);
			for (j = l = 0, len1 = path.length; l < len1; j = ++l) {
				p = path[j];
				out[i][j] = {
					X: Math.floor(p.x * this.scale),
					Y: Math.floor(p.y * this.scale)
				};
			}
		}
	}
	return out;
};

JSClipper.scaleDown = function(paths) {
	var i, j, k, l, len, len1, out, p, path;
	out = new Array(paths.length);
	if (paths.length) {
		for (i = k = 0, len = paths.length; k < len; i = ++k) {
			path = paths[i];
			out[i] = new Array(path.length);
			for (j = l = 0, len1 = path.length; l < len1; j = ++l) {
				p = path[j];
				out[i][j] = {
					x: Math.roundToPrecision(p.X / this.scale, 5),
					y: Math.roundToPrecision(p.Y / this.scale, 5)
				};
			}
			out[i].reverse();
		}
	}
	return out;
};

JSClipper.operation = function(subject, clip, clipType) {
	var scaledSubject, scaledClip, clipper, fillType, solution, succeeded;
	scaledSubject = this.scaleUp(subject);
	scaledClip = this.scaleUp(clip);
	clipper = new ClipperLib.Clipper();
	clipper.AddPaths(scaledSubject, ClipperLib.PolyType.ptSubject, true);
	clipper.AddPaths(scaledClip, ClipperLib.PolyType.ptClip, true);
	solution = [[]];
	fillType = ClipperLib.PolyFillType.pftNonZero;
	succeeded = clipper.Execute(clipType, solution, fillType, fillType);
	solution = this.scaleDown(solution);
	return solution;
};

JSClipper.subtract = function(subject, clip) {
	return this.operation(subject, clip, ClipperLib.ClipType.ctDifference);
};

JSClipper.union = function(subject, clip) {
	return this.operation(subject, clip, ClipperLib.ClipType.ctUnion);
};

// grow closed polygons outwards by delta
JSClipper.offset = function(paths, delta) {
	var scaledDelta = delta * this.scale;
	var scaledPaths = this.scaleUp(paths);
	var joinType = ClipperLib.JoinType.jtMiter;
	var miterLimit = 10;
	var clipperOffset = new ClipperLib.ClipperOffset(miterLimit, this.scale / 10);
	clipperOffset.AddPaths(scaledPaths, joinType, ClipperLib.EndType.etClosedPolygon);
	clipperOffset.Execute(scaledPaths, scaledDelta);
	return this.scaleDown(scaledPaths);
};

// outline of lines that extend delta to either side of each path
JSClipper.lineOffset = function(paths, delta, isClosed) {
	var autoFix, scaledDelta, scaledPaths, clipperOffset, endType, joinType, miterLimit, solution;
	if (isClosed == null) {
		isClosed = false;
	}
	if (delta < 0) {
		return path;
	}
	scaledDelta = delta * this.scale;
	scaledPaths = this.scaleUp(paths);
	joinType = ClipperLib.JoinType.jtMiter;
	miterLimit = 10;
	autoFix = true;
	clipperOffset = new ClipperLib.ClipperOffset(miterLimit);
	endType = isClosed ? ClipperLib.EndType.etClosedLine : ClipperLib.EndType.etOpenButt;
	clipperOffset.AddPaths(scaledPaths, joinType, endType);
	clipperOffset.Execute(scaledPaths, scaledDelta);
	solution = this.scaleDown(scaledPaths);
	return solution;
};
