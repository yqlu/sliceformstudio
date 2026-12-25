var longestStrip = 0;
var shortestSegment = Infinity;

// pick out all the pattern nodes from a patternTrace call
var nodePatternTrace = function(patternData) {
	return _.pluck(_.pluck(patternTrace(patternData), "pattern"), "this");
};

// given a pattern, trace out an array of contiguous patterns
var patternTrace = function(patternData) {

	var currPattern = patternData;
	var nextEdge = currPattern.end.edge;

	var traceEnd = patternUnidirectionalTrace(currPattern, nextEdge);

	var patternList = [{
		reverse: false,
		pattern: currPattern
	}].concat(traceEnd.patternList);

	if (!traceEnd.cycle) {
		var traceStart = patternUnidirectionalTrace(currPattern, currPattern.start.edge);
		_.map(traceStart.patternList, function(p) {
			p.reverse = !p.reverse;
		});
		patternList = traceStart.patternList.reverse().concat(patternList);
	}

	return {
		hasCycle: traceEnd.cycle,
		patternList: patternList
	};
};

// helper function in patternTrace: trace in one direction
var patternUnidirectionalTrace = function(patternData, nextEdge) {

	var currPattern = patternData;

	var patternList = [], cycle = false;

	while (nextEdge.joinedTo) {
		var selfPatternObject = _.find(nextEdge.patterns, function(p) {
			return p.pattern.this === currPattern.this;
		});

		var otherEdge = nextEdge.joinedTo.node.__data__;

		// only original edges (not dummy cropped edges) have pattern interfaces
		// but all edges we are tracing through .joinedTo are original edges
		// so we can assume they all have pattern interfaces

		var otherPatternIdentifier = _.min(_.filter(otherEdge.patternInterface, function(p) {
			return approxEq(p.proportion, 1 - selfPatternObject.proportion, config.proportionTolerance);
		}), function(p) {
			return Math.abs(p.angle - selfPatternObject.angle);
		});

		var otherPattern = _.find(otherEdge.patterns, function(p) {
			return approxEq(p.angle, otherPatternIdentifier.angle, config.anglesTolerance) &&
				approxEq(p.proportion, otherPatternIdentifier.proportion, config.proportionTolerance);
		});

		if (otherPatternIdentifier !== Infinity && typeof otherPattern === "undefined") {
			// pattern should have been mapped to another pattern
			// which has since been cropped away
			// quit the loop
			nextEdge = {};
		} else {

			if (typeof otherPattern === "undefined") {
				// no compatible pattern found, set up otherPattern
				// for shouldBeSelf === infinity and bouncing a few lines below
				otherPattern = {proportion: Infinity, angle: Infinity};
			}

			var shouldBeSelf = _.min(_.filter(nextEdge.patterns, function(p) {
				return approxEq(p.proportion, 1 - otherPattern.proportion, config.proportionTolerance);
			}), function(p) {
				return Math.abs(p.angle - otherPattern.angle);
			});

			if (shouldBeSelf === Infinity || shouldBeSelf.pattern.this !== selfPatternObject.pattern.this) {
				// unsuccessful crossing an edge
				// try bouncing instead

				var bouncePattern = _.find(nextEdge.patterns, function(p) {
					return p.pattern.this !== currPattern.this &&
						approxEq(p.proportion, selfPatternObject.proportion, config.proportionTolerance) &&
					// check that the pattern has not already been matched off
						p.pattern.this.parentNode !== null;
				});

				if (bouncePattern) {
					selfPatternObject.intersect = false;
					bouncePattern.intersect = false;

					// note that all instances of a tile share a reference to the same pattern object initially
					// when patterns are bounced, we need to mutate instances of the pattern
					// _.cloneDeep has poor performance, so here we shallow clone enough to change the necessary fields
					if (currPattern.start.edge.this === nextEdge.this) {
						currPattern.start = _.clone(currPattern.start);
						currPattern.intersectedVertices = _.clone(currPattern.intersectedVertices);
						currPattern.intersectedVertices[0] = _.clone(currPattern.intersectedVertices[0]);
						currPattern.start.intersect = false;
						currPattern.intersectedVertices[0].intersect = false;
					} else {
						currPattern.end = _.clone(currPattern.end);
						currPattern.intersectedVertices = _.clone(currPattern.intersectedVertices);
						currPattern.intersectedVertices[currPattern.intersectedVertices.length - 1] = _.clone(currPattern.intersectedVertices[currPattern.intersectedVertices.length - 1]);
						currPattern.end.intersect = false;
						_.last(currPattern.intersectedVertices).intersect = false;
					}
					if (bouncePattern.pattern.start.edge.this === nextEdge.this) {
						bouncePattern.pattern.start = _.clone(bouncePattern.pattern.start);
						bouncePattern.pattern.intersectedVertices = _.clone(bouncePattern.pattern.intersectedVertices);
						bouncePattern.pattern.intersectedVertices[0] = _.clone(bouncePattern.pattern.intersectedVertices[0]);
						bouncePattern.pattern.start.intersect = false;
						bouncePattern.pattern.intersectedVertices[0].intersect = false;
					} else {
						bouncePattern.pattern.end = _.clone(bouncePattern.pattern.end);
						bouncePattern.pattern.intersectedVertices = _.clone(bouncePattern.pattern.intersectedVertices);
						bouncePattern.pattern.intersectedVertices[bouncePattern.pattern.intersectedVertices.length - 1] = _.clone(bouncePattern.pattern.intersectedVertices[bouncePattern.pattern.intersectedVertices.length - 1]);
						bouncePattern.pattern.end.intersect = false;
						_.last(bouncePattern.pattern.intersectedVertices).intersect = false;
					}
					otherPattern = bouncePattern;
					otherEdge = nextEdge;
				} else {
					otherPattern  = null;
				}
			}

			if (otherPattern) {

				currPattern = otherPattern.pattern;

				var reverse;
				if (otherEdge === currPattern.start.edge) {
					nextEdge = currPattern.end.edge;
					reverse = false;
				} else {
					nextEdge = currPattern.start.edge;
					reverse = true;
				}

				if (currPattern.this === patternData.this) {
					// found a cycle! terminate
					cycle = true;
					nextEdge = {};
				} else {
					patternList.push({
						reverse: reverse,
						pattern: currPattern
					});
				}
			} else {
				nextEdge = {};
			}

		}
	}
	return {
		cycle: cycle,
		patternList: patternList
	};
};

// build a strip (array of arrays of lengths) based on a traced object
var buildStrip = function(traced) {

	var patternList = traced.patternList;

	var segs = _.map(patternList, function(p) {
		var intersectedSegments = p.pattern.this.__data__.intersectedSegments;
		if (p.reverse) {
			return _.map(_.cloneDeep(intersectedSegments), function(seg) {
				return seg.reverse();
			}).reverse();
		} else {
			return intersectedSegments;
		}
	});

	var builtSegments = _.cloneDeep(segs[0]);

	_.map(_.range(segs.length - 1), function(i) {
		var firstEdge = patternList[i].reverse ? patternList[i].pattern.start.edge : patternList[i].pattern.end.edge;
		var secondEdge = patternList[i+1].reverse ? patternList[i+1].pattern.end.edge : patternList[i+1].pattern.start.edge;
		var firstPatternObject = _.find(firstEdge.patterns, function(p) { return p.pattern.this === patternList[i].pattern.this; });
		var secondPatternObject = _.find(secondEdge.patterns, function(p) { return p.pattern.this === patternList[i+1].pattern.this; });
		console.assert(firstPatternObject.intersect === secondPatternObject.intersect,
			"Error: joined edges have conflicting intersection data.\n", firstPatternObject, secondPatternObject);
		console.assert(approxEq(firstPatternObject.proportion, (1 - secondPatternObject.proportion), config.proportionTolerance),
			"Error: joined edges have conflicting position data.\n", firstPatternObject, secondPatternObject);

		var nextSegment = _.cloneDeep(segs[i+1]);
		if (firstPatternObject.intersect) {
			_.last(builtSegments).extend(nextSegment[0]);
			nextSegment.shift();
			builtSegments = builtSegments.concat(nextSegment);
		} else if (approxEq(firstPatternObject.angle, secondPatternObject.angle, config.anglesTolerance)) {
			builtSegments[builtSegments.length - 1][builtSegments[builtSegments.length - 1].length - 1] += nextSegment[0][0];
			nextSegment[0].shift();
			_.last(builtSegments).extend(nextSegment[0]);
			nextSegment.shift();
			builtSegments = builtSegments.concat(nextSegment);
		} else {
			builtSegments = builtSegments.concat(nextSegment);
		}
	});

	if (traced.hasCycle) {
		var firstPattern = patternList[0];
		var lastPattern = patternList[patternList.length - 1];

		var firstEdge = firstPattern.reverse ? firstPattern.pattern.end.edge : firstPattern.pattern.start.edge;
		var lastEdge = lastPattern.reverse ? lastPattern.pattern.start.edge : lastPattern.pattern.end.edge;

		var firstPatternObject = _.find(firstEdge.patterns, function(p) { return p.pattern.this === firstPattern.pattern.this; });
		var lastPatternObject = _.find(lastEdge.patterns, function(p) { return p.pattern.this === lastPattern.pattern.this; });
		console.assert(firstPatternObject.intersect === lastPatternObject.intersect,
			"Error: joined edges have conflicting intersection data.\n", firstPatternObject, lastPatternObject);
		console.assert(approxEq(firstPatternObject.proportion, (1 - lastPatternObject.proportion), config.proportionTolerance),
			"Error: joined edges have conflicting position data.\n", firstPatternObject, lastPatternObject);

		if (firstPatternObject.intersect) {
			_.last(builtSegments).extend(_.cloneDeep(builtSegments[0]));
		} else {
			builtSegments.push(_.cloneDeep(builtSegments[0]));
		}
	}

	return builtSegments;
};

var redrawCanvas = function() {
	longestStrip = 0;
	shortestSegment = Infinity;

	traceCanvas.selectAll("g.group").each(function(d) {
		d.overPoints = [];
		d.underPoints = [];
		d.strips = [];
		// patternToStripLookup[index of tile in group][index of pattern in tile] is an index into strips
		d.patternToStripLookup = {};
	});

	traceCanvas.selectAll("g.group").each(function(d) {
		_.each(d.tiles, function(t, i) {
			t.indexInGroup = i;
		});

		var groupNode = this;

		// initially strictMode is true
		// groupPattern returns false if a strip of correct parity is found, quitting out of the inner loop
		// groupPattern returns true if the strip has indeterminate parity
		// iterate through all the strips to find one that works (which will quit out of inner loop)
		// but if i == number of patterns, no strips work, so flip strictMode to false
		// i.e. groupPattern will figure out an arbitrary parity if parity is indeterminate
		while ($(groupNode).find("path.pattern").length > 0) {
			var i = 0, strictMode = true;

			while (groupPattern($(groupNode).find("path.pattern")[i].__data__, strictMode)) {
				i += 1;
				if (i === $(groupNode).find("path.pattern").length) {
					i = 0;
					strictMode = false;
				}
			}
		}
	});

	offsetHash = {};
	traceCanvas.selectAll("g.group").each(generatePartitionedStrips);

	traceCanvas.selectAll("g.group").selectAll(".strip")
	.data(function(d) { return d.strips; })
	.enter()
	.append("path")
	.classed("strip", true)
	.each(function(d, i) {
		d.this = this;
		d.id = i;
		_.each(_.pluck(d.patternList, "pattern"), function(p) {
			p.assembleCounterpart.assignStripColor = function(color) {
				assignStripColor(d.this, d.stripData, color, _.pluck(d.patternList, "pattern"));
			};
			p.assembleCounterpart.isStripAssigned = function() {
				return d3.select(d.this).attr("assignedColor");
			};
		});
	})
	.attr("d", recomputeContoursFromOffsetData)
	.on("mouseover", function() {
		d3.select(this).classed("hover", true);
	}).on("mouseout", function() {
		d3.select(this).classed("hover", false);
	})
	.on("click", function(d) {
		var selectedColor = $("#spectrum").spectrum('get').toHexString();
		assignStripColor(this, d.stripData, selectedColor, _.pluck(d.patternList, "pattern"));
		updateStripTable();
	});
};

// path data for a whole strip, i.e. the outlines of all its visible chunks
var recomputeContoursFromOffsetData = function(d) {
	var offset = thicknessSlider.getValue() / 2 + 0.1;
	return _.map(d.offsetData, function(o, i) {
		o.recompute(offset);
		return o.svgContour;
	}).join(" ");
};

// as above, but only recomputes the chunks at the ends of the strip
// used when only the extension length has changed
var recomputeExtendedContours = function(d) {
	var offset = thicknessSlider.getValue() / 2 + 0.1;
	return _.map(d.offsetData, function(o, i) {
		if (d.extendedStart && i === 0) {
			o.recompute(offset);
		} else if (d.extendedEnd && i === d.offsetData.length - 1) {
			o.recompute(offset);
		}
		return o.svgContour;
	}).join(" ");
};

// cache of outlines that have been computed at the current thickness
// chunks that are the same up to translation and rotation share an outline
var offsetHash = {};

// squared lengths of the first and last segments of a list of points
var firstLastLen = function(points) {
	var firstLen = Math.roundToPrecision(num.norm2Squared([points[1].x - points[0].x, points[1].y - points[0].y]), 1);
	var lastLen = Math.roundToPrecision(num.norm2Squared([
		points[points.length - 2].x - points[points.length - 1].x,
		points[points.length - 2].y - points[points.length - 1].y]), 1);
	return [firstLen, lastLen];
};

// OffsetData computes the outline of one visible chunk of a strip.
// thisP is the points of the chunk, which runs between two crossings where the strip goes under
// startP and endP are the points of the strips that pass over it at either end,
// whose outlines are cut out of this one
function OffsetData(thisP, startP, endP) {
	this.flipped = false;
	this.startFlipped = false;
	this.endFlipped = false;
	this.startLooped = false;
	this.endLooped = false;

	// put points into a canonical order, so that equivalent chunks have the same hash
	if (thisP.length > 1) {
		var thisLen = firstLastLen(thisP);
		if (thisLen[0] == thisLen[1]) {
			flipped = null;
		} else if (thisLen[1] > thisLen[0]) {
			var tmp = startP;
			startP = endP;
			endP = tmp;
			thisP.reverse();
			this.flipped = true;
		}
	}

	if (startP === null || typeof startP === "undefined") {
		startP = [];
	}
	if (endP === null || typeof endP === "undefined") {
		endP = [];
	}

	// a strip is looped if it crosses the same strip that it ends at
	if (startP.length >= 2) {
		var startLen = firstLastLen(startP);
		if (startLen[1] > startLen[0]) {
			startP.reverse();
			this.startFlipped = true;
		}
		var startFirst = startP[0];
		var startLast = startP[startP.length - 1];
		this.startLooped = _.any(thisP, function(p) {
			return ((approxEq(p.x, startFirst.x) && approxEq(p.y, startFirst.y)) ||
				(approxEq(p.x, startLast.x) && approxEq(p.y, startLast.y))) &&
				p.x !== null && p.y !== null;
		});
	}

	if (endP.length >= 2) {
		var endLen = firstLastLen(endP);
		if (endLen[1] > endLen[0]) {
			endP.reverse();
			this.endFlipped = true;
		}
		var endFirst = endP[0];
		var endLast = endP[endP.length - 1];
		this.endLooped = _.any(thisP, function(p) {
			return ((approxEq(p.x, endFirst.x) && approxEq(p.y, endFirst.y)) ||
				(approxEq(p.x, endLast.x) && approxEq(p.y, endLast.y))) &&
				p.x !== null && p.y !== null;
		});
	}

	if (this.flipped === null && _.min(endLen || []) < _.min(startLen | [])) {
		tmp = startP;
		startP = endP;
		endP = tmp;
		thisP.reverse();
		this.flipped = true;
	}

	// a chunk is self-looped if it crosses over one of its own ends
	this.selfStartLooped = _.any(thisP.slice(1), function(p) {
		return approxEq(p.x, thisP[0].x) && approxEq(p.y, thisP[0].y);
	});
	this.selfEndLooped = _.any(thisP.slice(0, thisP.length - 1), function(p) {
		return approxEq(p.x, thisP[thisP.length - 1].x) && approxEq(p.y, thisP[thisP.length - 1].y);
	});

	this.thisP = thisP;
	this.startP = startP;
	this.endP = endP;
	this.svgContour = "";
}

// remove placeholder points, and a duplicated point at either end
OffsetData.prototype.cleanP = function(points) {
	points = _.filter(points, function(p) {
		return p.x !== null && p.y !== null;
	});
	if (points === null || typeof points === "undefined") {
		return [];
	} else if (points.length < 2) {
		return points;
	} else if (points[0].x === points[1].x && points[0].y === points[1].y) {
		return points.slice(1);
	} else if (points[points.length - 1].x === points[points.length - 2].x &&
		points[points.length - 1].y === points[points.length - 2].y) {
		return points.slice(0, points.length - 1);
	} else {
		return points;
	}
};

OffsetData.prototype.recompute = function(offset) {
	var thisP = this.cleanP(this.thisP);

	if (thisP.length <= 1) {
		this.svgContour = "";
	} else {
		var contour;
		var hash = JSON.stringify([this.hashP(thisP), this.hashP(this.startP, thisP), this.hashP(this.endP, thisP)]);

		if (typeof offsetHash[hash] === "undefined") {
			contour = JSClipper.lineOffset([thisP], offset);

			if (this.selfStartLooped) {
				// chunk goes over its own start, so cut the rest of the chunk out of the first segment
				var firstSegment = thisP.slice(0, 2);
				var firstContour = JSClipper.lineOffset([firstSegment], offset);
				var restContour = JSClipper.lineOffset([thisP.slice(2)], offset + 0.01);
				var cutFirstContour = JSClipper.subtract(firstContour, restContour);
				// overlap slightly with the first segment so that the union has no seam
				var rest = thisP.slice(1);
				rest.unshift({
					x: firstSegment[1].x + 0.01 * (firstSegment[0].x - firstSegment[1].x),
					y: firstSegment[1].y + 0.01 * (firstSegment[0].y - firstSegment[1].y)
				});
				contour = JSClipper.union(cutFirstContour, JSClipper.lineOffset([rest], offset));
			} else if (this.selfEndLooped) {
				// likewise for the last segment
				var lastSegment = thisP.slice(thisP.length - 2);
				var lastContour = JSClipper.lineOffset([lastSegment], offset);
				var restContour = JSClipper.lineOffset([thisP.slice(0, thisP.length - 2)], offset + 0.01);
				var cutLastContour = JSClipper.subtract(lastContour, restContour);
				var rest = thisP.slice(0, thisP.length - 1);
				rest.push({
					x: lastSegment[0].x + 0.01 * (lastSegment[1].x - lastSegment[0].x),
					y: lastSegment[0].y + 0.01 * (lastSegment[1].y - lastSegment[0].y)
				});
				contour = JSClipper.union(cutLastContour, JSClipper.lineOffset([rest], offset));
			}

			if (this.startLooped || this.selfStartLooped) {
				if (this.startLooped && !this.selfStartLooped) {
					// only cut out the part of the other strip near the crossing
					var startP = this.startP;
					var crossingIdxs = _.filter(_.map(this.startP, function(p, i) {
						return (approxEq(p.x, thisP[0].x) && approxEq(p.y, thisP[0].y)) ? i : null;
					}));
					contour = JSClipper.subtract(contour, JSClipper.lineOffset(_.map(crossingIdxs, function(i) {
						return startP.slice(i - 1, i + 2);
					}), offset));
				}
			} else {
				contour = JSClipper.subtract(contour, JSClipper.lineOffset([this.cleanP(this.startP)], offset));
			}

			if (this.endLooped || this.selfEndLooped) {
				if (!this.selfEndLooped && !this.selfEndLooped) {
					var endP = this.endP;
					var crossingIdxs = _.filter(_.map(this.endP, function(p, i) {
						return (approxEq(p.x, thisP[thisP.length - 1].x) && approxEq(p.y, thisP[thisP.length - 1].y)) ? i : null;
					}));
					contour = JSClipper.subtract(contour, JSClipper.lineOffset(_.map(crossingIdxs, function(i) {
						return endP.slice(i - 1, i + 2);
					}), offset));
				}
			} else {
				contour = JSClipper.subtract(contour, JSClipper.lineOffset([this.cleanP(this.endP)], offset));
			}

			offsetHash[hash] = this.normalizeContour(thisP, contour);
		} else {
			var normalizedContour = offsetHash[hash];
			contour = this.denormalizeContour(thisP, normalizedContour);
		}

		this.svgContour = _.map(contour, function(c) { return line(c) + "Z"; }).join(" ");
		return this.svgContour;
	}
	return this.svgContour;
};

var almostComplete = function(points) {
	var first = points[0];
	var last = points[points.length - 1];
	var vector = [first.x - last.x, first.y - last.y];
	var norm = num.norm2(vector);
	var gap = 2;
	var factor = (norm - gap) / norm;
	var almostFirst = {x: last.x + factor * vector[0], y: last.y + factor * vector[1]};
	return points.concat(almostFirst);
};

// normalizeContour moves a contour to a frame of reference where the first segment of
// thisP starts at the origin and lies along an axis. denormalizeContour is the inverse
OffsetData.prototype.denormalizeContour = function(thisP, contour) {
	var rotation = num.rotate(-num.getAngle(thisP[1].x - thisP[0].x, thisP[1].y - thisP[0].y));
	return _.map(contour, function(path) {
		return _.map(path, function(p) {
			var rotated = num.dot([p[0], p[1], 1], rotation);
			return {x: rotated[0] + thisP[0].x, y: rotated[1] + thisP[0].y};
		});
	});
};

OffsetData.prototype.normalizeContour = function(thisP, contour) {
	var rotation = num.rotate(num.getAngle(thisP[1].x - thisP[0].x, thisP[1].y - thisP[0].y));
	return _.map(contour, function(path) {
		return _.map(path, function(p) {
			var rotated = num.dot([p.x - thisP[0].x, p.y - thisP[0].y, 1], rotation);
			rotated.pop();
			return rotated;
		});
	});
};

// coordinates of points in the same frame of reference, given by the first segment of reference
OffsetData.prototype.hashP = function(points, reference) {
	if (points === null || typeof points === "undefined") {
		return [];
	}
	if (reference === null || typeof reference === "undefined") {
		reference = points;
	}
	var rotation = num.rotate(num.getAngle(reference[1].x - reference[0].x, reference[1].y - reference[0].y));
	return num.matrixRound(_.map(points === reference ? points.slice(1) : points, function(p) {
		var rotated = num.dot([p.x - reference[0].x, p.y - reference[0].y, 1], rotation);
		rotated.pop();
		return rotated;
	}), 1);
};

// for debugging
var drawCircle = function(x, y) {
	d3.select(traceCanvas.selectAll("g.group")[0][0])
	.append("circle")
	.attr("cx", x)
	.attr("cy", y)
	.attr("r", 3)
	.attr("fill", "green");
};

// split each strip of a group into the chunks that are visible, i.e. between consecutive
// crossings where it goes under, and set up the data needed to compute their outlines
var generatePartitionedStrips = function(group) {

	_.each(group.strips, function(strip, stripIdx) {
		var chunk;

		// pair up sections, so that every pair has an over crossing in the middle
		// res.direction and extendedStart determine whether the first section is on its own
		if (strip.hasCycle) {
			console.assert(strip.sections.length % 2 == 0, "Closed loops must have an even number of over/unders.");
			if (strip.res.direction) {
				chunk = _.chunk(strip.sections.slice(1).concat([strip.sections[0]]), 2);
			} else {
				chunk = _.chunk(strip.sections, 2);
			}
		} else if (strip.res.direction) {
			if (strip.extendedStart) {
				chunk = _.chunk(strip.sections, 2);
			} else {
				chunk = [[strip.sections[0]]].concat(_.chunk(_.tail(strip.sections), 2));
			}
		} else {
			if (strip.extendedStart) {
				chunk = [[strip.sections[0]]].concat(_.chunk(_.tail(strip.sections), 2));
			} else {
				chunk = _.chunk(strip.sections, 2);
			}
		}

		// flatten sections into points, without repeating the point shared by adjacent sections
		// unless they are on either side of a non-planar join
		chunk = _.map(chunk, function(sections, i) {
			return _.map(sections, function(section, j) {
				if (j === 0) {
					return section;
				} else {
					var pt = section[0].pt;
					if (pt && pt.edge && pt.edge.joinedTo && !pt.edge.joinedTo.isPlanar) {
						return section;
					} else {
						return _.tail(section);
					}
				}
			});
		});
		strip.chunks = _.map(chunk, _.flatten);

		// split up chunks at non-planar joins, with placeholder points where they are cut
		for (var i = 0; i < strip.chunks.length; i++) {
			var chunk = strip.chunks[i];
			for (var j = 0; j < chunk.length; j++) {
				var chunk = strip.chunks[i];
				if (j > 0 && j < chunk.length - 2) {
					var pt = chunk[j].pt;
					var nextPt = chunk[j+1].pt;
					if (pt.edge && pt.edge.joinedTo && !pt.edge.joinedTo.isPlanar &&
						nextPt.edge && nextPt.edge.joinedTo && !nextPt.edge.joinedTo.isPlanar) {
						var firstHalf = chunk.slice(0, j + 1);
						var secondHalf = chunk.slice(j + 1);
						firstHalf.push({x: null, y: null, pt: {intersect: false}});
						secondHalf.unshift({x: null, y: null, pt: {intersect: false}});
						strip.chunks.splice(i, 1, firstHalf, secondHalf);
					}
				}
			}
		}
	});

	_.each(group.strips, function(strip, stripIdx) {
		strip.offsetData = _.map(strip.chunks, function(chunk, chunkIdx) {
			var first = chunk[0];
			var last = _.last(chunk);
			var startPattern = null;
			var endPattern = null;

			// find the patterns that cross over the start and end of this chunk
			if (typeof first.pt.edge !== "undefined") {
				// crossing is at the edge of a tile, so look for another pattern at the same position
				startPattern = _.find(first.pt.edge.patterns, function(p) {
					return p.pattern.index !== first.pattern.index &&
						approxEq(p.proportion, first.pt.proportion, config.proportionTolerance);
				});
				if (startPattern) {
					var id = first.pattern.id;
					startPattern = group.tiles[id[0]].patterns[startPattern.pattern.index];
				} else if (first.pt.intersect && first.pt.edge.joinedTo) {
					// otherwise it is in the adjoining tile
					var otherTile = first.pt.edge.joinedTo.node.__data__;
					startPattern = _.find(otherTile.patterns, function(p) {
						return approxEq(p.proportion, first.pt.proportion, config.proportionTolerance);
					});
					var id = startPattern.pattern.id;
					startPattern = group.tiles[id[0]].patterns[id[1]];
				}
			} else if (typeof first.pt.otherPatternIdx !== "undefined") {
				var id = first.pattern.id;
				startPattern = group.tiles[id[0]].patterns[first.pt.otherPatternIdx];
			}

			if (typeof last.pt.edge !== "undefined") {
				endPattern = _.find(last.pt.edge.patterns, function(p) {
					return p.pattern.index !== last.pattern.index &&
						approxEq(p.proportion, last.pt.proportion, config.proportionTolerance);
				});
				if (endPattern) {
					var id = last.pattern.id;
					endPattern = group.tiles[id[0]].patterns[endPattern.pattern.index];
				} else if (last.pt.intersect && last.pt.edge.joinedTo) {
					var otherTile = last.pt.edge.joinedTo.node.__data__;
					endPattern = _.find(otherTile.patterns, function(p) {
						return approxEq(p.proportion, last.pt.proportion, config.proportionTolerance);
					});
					var id = endPattern.pattern.id;
					endPattern = group.tiles[id[0]].patterns[id[1]];
				}
			} else if (typeof last.pt.otherPatternIdx !== "undefined") {
				var id = last.pattern.id;
				endPattern = group.tiles[id[0]].patterns[last.pt.otherPatternIdx];
			}

			// then find the chunks of their strips that go over the crossing
			if (startPattern) {
				var startStrip = group.strips[group.patternToStripLookup[startPattern.id[0]][startPattern.id[1]]];
				var startChunks = _.filter(_.map(startStrip.chunks, function(c) {
					var crossing = _.filter(_.map(c, function(p, i) {
						if (i === 0 || i === c.length - 1) {
							return null;
						}
						return (approxEq(p.x, first.x) && approxEq(p.y, first.y)) ? p : null;
					}))[0];
					if (crossing === null || typeof crossing === "undefined") {
						return [];
					} else if (crossing.pt.edge && crossing.pt.edge.joinedTo && !crossing.pt.edge.joinedTo.isPlanar) {
						return [];
					} else {
						return c;
					}
				}), function(c) { return c.length > 0; });
				if (startChunks.length === 0) {
					console.warn("Unable to find correct other start partition, probably a self loop",
						first, startPattern.id, group.strips, startStrip, group.patternToStripLookup);
				}
				var startP = _.flatten(startChunks);
			}

			if (endPattern) {
				var endStrip = group.strips[group.patternToStripLookup[endPattern.id[0]][endPattern.id[1]]];
				var endChunks = _.filter(_.map(endStrip.chunks, function(c) {
					var crossing = _.filter(_.map(c, function(p, i) {
						if (i === 0 || i === c.length - 1) {
							return null;
						}
						return (approxEq(p.x, last.x) && approxEq(p.y, last.y)) ? p : null;
					}))[0];
					if (crossing === null || typeof crossing === "undefined") {
						return [];
					} else if (crossing.pt.edge && crossing.pt.edge.joinedTo && !crossing.pt.edge.joinedTo.isPlanar) {
						return [];
					} else {
						return c;
					}
				}), function(c) { return c.length > 0; });
				if (endChunks.length === 0) {
					console.warn("Unable to find correct other end partition, probably a self loop",
						last, chunk, endPattern.id, strip, endStrip, group.patternToStripLookup);
				}
				var endP = _.flatten(endChunks);
			}

			return new OffsetData(chunk, startP, endP);
		});
	});
};

// effectively the same loop as redrawCanvas, but done for each tile
// performed as a check to make sure that individually tiles
// have patterns that can go over-under in the first place
var overUnderPerTile = function(tile) {
	var patterns = _.map(tile.patterns, function(p) {
		return _.map(p.sections, function(section) {
			return _.map(section, function(v) {
				return {
					x: v.coords[0],
					y: v.coords[1],
					pt: {coords: v.coords, intersect: v.intersect}
				};
			});
		});
	});

	var overPoints = [];
	var underPoints = [];

	var assignAndEjectPattern = function(pattern, overPoints, underPoints, strictMode) {
		var res = determineOverUnder(pattern, false, overPoints, underPoints, strictMode);
		if (res.status === "ERROR") {
			var msg = "Error: unable to find consistent assignment of over and under.";
			throw msg;
		} else if (res.status === "INDETERMINATE") {
			return true;
		} else {
			patterns.splice(_.indexOf(patterns, pattern), 1);
			return false;
		}
	};

	try {
		while (patterns.length > 0) {
			var i = 0, strictMode = true;

			while (assignAndEjectPattern(patterns[i], overPoints, underPoints, strictMode)) {
				i += 1;
				if (i === patterns.length) {
					i = 0;
					strictMode = false;
				}
			}
		}
		return true;
	} catch (e) {
		console.error(e);
		return false;
	}
};

var groupPattern = function(patternData, strictMode) {

	var traced = patternTrace(patternData);
	var patternList = traced.patternList;

	var groupNode = patternData.this.parentNode.parentNode;

	// the strip as an array of sections, each of which runs from one crossing to the next
	var sections = [];

	if (traced.hasCycle) {
		patternList = patternList.slice(1).concat([patternList[0]]);
	}

	for (var i = 0; i < patternList.length; i++) {
		var p = patternList[i];
		var transform = p.pattern.this.parentNode.__data__.transform;

		var patternSections = _.map(p.pattern.sections, function(section) {
			return section.slice();
		});

		if (p.reverse) {
			patternSections.reverse();
			_.each(patternSections, function(section) {
				section.reverse();
			});
		}

		var convertedSections = _.map(patternSections, function(section) {
			return _.map(section, function(pt) {
				var ans = num.dot(transform, pt.coords.concat([1]));
				return {x: ans[0], y: ans[1], pt: pt, pattern: p.pattern};
			});
		});

		if (i > 0) {
			var prev = patternList[i-1];
			var prevEnd = prev.reverse ? prev.pattern.start : prev.pattern.end;
			var thisEnd = p.reverse ? p.pattern.end : p.pattern.start;
			if (!thisEnd.intersect) {
				// no crossing where the patterns meet, so join up the sections on either side
				console.assert(!prevEnd.intersect);
				sections[sections.length - 1].extend(convertedSections[0].slice(1));
				convertedSections = convertedSections.slice(1);
			}
		} else {
			firstConvertedSections = convertedSections;
		}

		if (i === patternList.length - 1 && traced.hasCycle) {
			var next = patternList[0];
			var nextEnd = next.reverse ? next.pattern.end : next.pattern.start;
			var thisEnd = p.reverse ? p.pattern.start : p.pattern.end;
			if (!thisEnd.intersect) {
				// likewise where the end of a loop meets its start
				console.assert(!nextEnd.intersect);
				if (convertedSections.length > 1) {
					sections[0] = convertedSections[convertedSections.length - 1].concat(sections[0].slice(1));
					convertedSections = convertedSections.slice(0, convertedSections.length - 1);
				} else {
					var lastSectionOfLoop = sections.pop();
					sections[0] = lastSectionOfLoop.concat(sections[0]);
				}
			}
		}

		sections.extend(convertedSections);
	}

	var extendedEnd = false, extendedStart = false;

	// extend start and end segments as appropriate

	var lastSection = _.last(sections);
	if (_.last(lastSection).pt.intersect && !traced.hasCycle) {
		var finalPts = _.takeRight(lastSection, 2);
		var finalCoord = [finalPts[1].x, finalPts[1].y];
		var finalVector = [finalPts[1].x - finalPts[0].x, finalPts[1].y - finalPts[0].y];
		var finalExtension = num.vecSum(finalCoord, num.vecProd(num.normalize(finalVector), extensionSlider.getValue() * config.sidelength));
		sections.push([_.last(lastSection), {
			x: finalExtension[0],
			y: finalExtension[1],
			pt: {intersect: false, coords: finalExtension}
		}]);
		extendedEnd = true;
	}

	var firstSection = _.first(sections);
	if (_.first(firstSection).pt.intersect && !traced.hasCycle) {
		var initialPts = _.take(firstSection, 2);
		var initialCoord = [initialPts[0].x, initialPts[0].y];
		var initialVector = [initialPts[0].x - initialPts[1].x, initialPts[0].y - initialPts[1].y];
		var initialExtension = num.vecSum(initialCoord, num.vecProd(num.normalize(initialVector), extensionSlider.getValue() * config.sidelength));
		sections.unshift([{
			x: initialExtension[0],
			y: initialExtension[1],
			pt: {intersect: false, coords: initialExtension}
		}, _.first(firstSection)]);
		extendedStart = true;
	}

	// assign over and under
	var group = groupNode.__data__;
	var overPoints = group.overPoints;
	var underPoints = group.underPoints;
	var strips = group.strips;
	var patternToStripLookup = group.patternToStripLookup;

	// whether the strip goes over at its first crossing
	var direction;

	// leave out the extensions, which don't end at a crossing
	var unextendedSections = sections;
	if (extendedStart) {
		var unextendedSections = unextendedSections.slice(1);
	}
	if (extendedEnd) {
		var unextendedSections = unextendedSections.slice(0, unextendedSections.length - 1);
	}

	var res = determineOverUnder(unextendedSections, traced.hasCycle, overPoints, underPoints, strictMode);
	if (res.status === "ERROR") {
		var msg = "Error: unable to find consistent assignment of over and under.";
		bootbox.alert(msg);
		throw msg;
	} else if (res.status === "INDETERMINATE") {
		return true;
	} else {
		direction = res.direction;
	}

	var stripIdx = strips.length;
	_.each(patternList, function(p) {
		var pattern = p.pattern;
		var tile = pattern.this.parentNode.__data__;
		var tileIdx = tile.indexInGroup;
		var patternIdx = pattern.index;
		pattern.id = [tileIdx, patternIdx];
		if (typeof patternToStripLookup[tileIdx] === "undefined") {
			patternToStripLookup[tileIdx] = {};
		}
		patternToStripLookup[tileIdx][patternIdx] = stripIdx;
	});

	var strip = buildStrip(traced);

	if (extendedStart) {
		_.first(strip).unshift(extensionSlider.getValue() * config.sidelength);
	}
	if (extendedEnd) {
		_.last(strip).push(extensionSlider.getValue() * config.sidelength);
	}

	shortestSegment = Math.min(shortestSegment, _.min(_.map(strip, function(s) { return _.min(s); })));
	longestStrip = Math.max(longestStrip,
		_.reduce(_.map(strip, function(s) {
			return _.reduce(s, function(a,b) { return a + b; });
		}), function(a,b) { return a + b; }));

	// move the ends of the strip, called with an element of group.strips as this
	var updateExtension = function(newLength) {
		if (extendedStart) {
			var initialExtension = num.vecSum(initialCoord, num.vecProd(num.normalize(initialVector), newLength * config.sidelength));
			var firstOffsetData = this.offsetData[0];
			if (firstOffsetData.flipped) {
				firstOffsetData.thisP[firstOffsetData.thisP.length - 1] = {
					x: initialExtension[0],
					y: initialExtension[1],
					pt: {intersect: false, coords: initialExtension}
				};
			} else {
				firstOffsetData.thisP[0] = {
					x: initialExtension[0],
					y: initialExtension[1],
					pt: {intersect: false, coords: initialExtension}
				};
			}
			_.first(strip)[0] = newLength * config.sidelength;
		}

		if (extendedEnd) {
			var finalExtension = num.vecSum(finalCoord, num.vecProd(num.normalize(finalVector), newLength * config.sidelength));
			var lastOffsetData = _.last(this.offsetData);
			if (lastOffsetData.flipped) {
				lastOffsetData.thisP[0] = {
					x: finalExtension[0],
					y: finalExtension[1],
					pt: {intersect: false, coords: finalExtension}
				};
			} else {
				lastOffsetData.thisP[lastOffsetData.thisP.length - 1] = {
					x: finalExtension[0],
					y: finalExtension[1],
					pt: {intersect: false, coords: finalExtension}
				};
			}
			_.last(strip)[_.last(strip).length - 1] = newLength * config.sidelength;
		}
	};

	strips.push({
		res: res,
		sections: sections,
		updateExtension: updateExtension,
		extendedStart: extendedStart,
		extendedEnd: extendedEnd,
		hasCycle: traced.hasCycle,
		stripData: strip,
		patternList: traced.patternList
	});

	var groupedNodes = _.pluck(_.pluck(patternList, "pattern"), "this");
	d3.selectAll(groupedNodes).remove();

	return false; // successful, quit out of loop
};

// returns every other crossing along a strip, starting from the first if bool is true
var everyOtherIntersect = function(sections, hasCycle, bool) {
	var crossings = _.map(_.range(sections.length), function(i) {
		if (i === 0) {
			return [sections[0][0]];
		} else {
			var point = sections[i][0];
			if (point.pt.edge && point.pt.edge.joinedTo && !point.pt.edge.joinedTo.isPlanar) {
				// tiles don't line up at a non-planar join, so the crossing is in two places
				var prevPoint = _.last(sections[i-1]);
				return [prevPoint, point];
			} else {
				return [point];
			}
		}
	});
	if (!hasCycle) {
		crossings.push([_.last(_.last(sections))]);
	}
	return _.flatten(_.filter(crossings, function(c, i) {
		return (i % 2 === 0) === bool;
	}));
};

// returns {direction: bool, status: "SUCCESS" / "INDETERMINATE" / "ERROR"
// success: assigned over/under correctly
// indeterminate: try again later, currently underdefined
// error: overconstrained, no possible assignment
var determineOverUnder = function(sections, hasCycle, overPoints, underPoints, strictMode) {

	var direction;
	var evenPoints = everyOtherIntersect(sections, hasCycle, true);
	var oddPoints = everyOtherIntersect(sections, hasCycle, false);

	if (overPoints.length === 0) {
		// easy step: no constraints, so just arbitrarily assign over and under
		direction = true;
	} else if (_.any(evenPoints, function(p1) {
		return _.any(overPoints, function(p2) {
			return approxEq(p1.x, p2.x) && approxEq(p1.y, p2.y);
		});
	})) {
		// cannot go in over; put in under
		if (_.any(evenPoints, function(p1) {
			return _.any(underPoints, function(p2) {
				return approxEq(p1.x, p2.x) && approxEq(p1.y, p2.y);
			});
		})) {
			// unable to find consistent assignment of over and under
			console.warn(overPoints, underPoints, evenPoints);
			return {status: "SUCCESS", direction: direction};
		}
		direction = false;
	} else if (strictMode && !_.any(evenPoints, function(p1) {
		return _.any(underPoints, function(p2) {
			return approxEq(p1.x, p2.x) && approxEq(p1.y, p2.y);
		});
	})) {
		// no constraints from the even points, so check the odd points
		if (_.any(oddPoints, function(p1) {
			return _.any(overPoints, function(p2) {
				return approxEq(p1.x, p2.x) && approxEq(p1.y, p2.y);
			});
		})) {
			direction = true;
		} else if (_.any(oddPoints, function(p1) {
			return _.any(underPoints, function(p2) {
				return approxEq(p1.x, p2.x) && approxEq(p1.y, p2.y);
			});
		})) {
			direction = false;
		} else {
			// current pattern does not intersect existing patterns at all
			// adding it to list may result in future contradictions
			return {status: "INDETERMINATE"}; // Try next element
		}
	} else {
		direction = true;
	}

	if (direction) {
		overPoints.extend(evenPoints);
		underPoints.extend(oddPoints);
	} else {
		overPoints.extend(oddPoints);
		underPoints.extend(evenPoints);
	}
	return {status: "SUCCESS", direction: direction};
};

var emphasizeStrips = function(nodes, color) {
	d3.selectAll(".strip").style("stroke-width", 0);
	d3.selectAll(".strip").style("fill", "gainsboro");
	d3.selectAll(nodes).style("fill", color);
};

var colorAllStrips = function() {
	_.each(colorMap, function(c) {
		d3.selectAll(_.pluck(c.strips, "node")).style("fill", c.color.hex);
	});
	d3.selectAll(".strip").style("stroke-width", 0.5);
};

var getStripParameters = function() {
	return {
		stripHeight: stripHeight.getValue(),
		widthFactor: widthFactor.getValue(),
		interSpacing: interSpacing.getValue(),
		printWidth: printWidth.getValue(),
		printHeight: printHeight.getValue()
	};
};

var getSvgBlob = function() {
	var xmlPrefix = "<?xml version='1.0' encoding='utf-8'?>";
	genSVG(stripSvgInput, _.merge(getStripParameters(), {
		selector: "#tmpSvg",
		resetTransform: true,
		forDisplay: false
	}));
	var svg = d3.select("#tmpSvg").select("svg").node();
	var serializer = new XMLSerializer();
	return new Blob([xmlPrefix + serializer.serializeToString(svg)], {type: "image/svg+xml"});
};

var stripSvgSliderChange = function() {
	genSVG(stripSvgInput, _.merge(getStripParameters(), {
		selector: "#stripCutSvg",
		resetTransform: false,
		forDisplay: true
	}));
};


var downloadStripsClick = function(d, filename) {
	stripSvgInput = _.pluck(d.strips, "lengths");
	$("#stripFilename").val(filename || currentFilename + "_" + d.color.id + ".svg").focus();
	genSVG(stripSvgInput, _.merge(getStripParameters(), {
		selector: "#stripCutSvg",
		resetTransform: true,
		forDisplay: true
	}));
	// recompute widthFactor
	widthFactor.setValue(widthFactor.getValue());
	$("#downloadStripModal").modal("show");
	d3.select("#downloadStripConfirm")
	.on("click", function() {
		saveAs(getSvgBlob(), $("#stripFilename").val());
		$("#downloadStripModal").modal("hide");
	});
};

// update display for strip table
var updateStripTable = function() {
	var collapsedColorSlots = _.filter(colorMap, function(c) {
		return d3.select("#collapse" + c.id)[0][0] &&
		d3.select("#collapse" + c.id).style("display") === "none";
	});

	var update = sidebarForm
	.selectAll("div.color-slot")
	.data(colorMap);

	noneSoFar.style("display", "none");
	resetAllStrips.style("display", "block");

	update.enter().append("div").classed("color-slot", true);

	update.exit().remove();

	// on Firefox the drag-update of a list item fires off mouseover and mouseout events
	// on previously adjacent nodes. Use mostRecentDrag to only action mouseover and mouseout
	// events that are > 100ms after the end of a drag update.
	var mostRecentDrag = new Date(0);

	update.html("").append("a")
	.classed("pull-right btn btn-primary btn-xs", true)
	.on("click", function(d) {
		downloadStripsClick(d);
	})
	.append("i").classed("fa fa-download fa-fw", true);

	update.append("input")
	.attr("type", "text")
	.classed("pull-right", true)
	.attr("id", function(d) { return "spectrum" + d.id; })
	.each(function(d) {
		$(this).spectrum({
			appendTo: "#body",
			color: d.color.hex,
			showPaletteOnly: true,
			showInput: true,
			showButtons: false,
			preferredFormat: "rgb",
			togglePaletteOnly: true,
			togglePaletteMoreText: 'More',
			togglePaletteLessText: 'Less',
			palette: spectrumPalette,
			show: fixSpectrumTooltips,
			localStorageKey: "spectrum.sliceformstudio",
			change: function(color) {
				var colorSlot = $(this).parent();
				var oldColor = $(this).parent()[0].__data__;

				var colorHex = color.toHexString().substring(1).toUpperCase();
				// add to colorMap if doesn't exist
				var newColor = _.clone(_.find(flatColorPalette, function(c) {
					return c.hex === colorHex;
				}));

				if (newColor) {
					newColor.hex = "#" + newColor.hex;
					newColor.id = newColor.name.replace(/ /g, '_').toLowerCase();
				} else {
					newColor = {hex: "#" + colorHex, name: "#" + colorHex, id: colorHex};
				}
				_.extend(oldColor.color, newColor);
				d3.select(colorSlot[0]).select(".colorLabel span")
				.text(newColor.name + " (" + oldColor.strips.length + ")");
				colorAllStrips();
			},
			move: function(color) {
				d3.select(this.parentNode).select(".sp-preview-inner")
				.classed("sp-preview-dark", color.toHsl().l < 0.5)
				.classed("sp-preview-light", color.toHsl().l >= 0.5);
			}
		});
		d3.select(this.parentNode).select(".sp-preview-inner")
		.classed("sp-preview-dark", tinycolor(d.color.hex).toHsl().l < 0.5)
		.classed("sp-preview-light", tinycolor(d.color.hex).toHsl().l >= 0.5);

	});

	update.append("h5").classed("colorLabel", true)
	.attr("id", function(d) { return "collapser" + d.id; })
	.html(function(d) {
		var caret = _.contains(collapsedColorSlots, d) ? "fa-caret-right" : "fa-caret-down";
		return "<i class='fa fa-fw " + caret + "'></i> <span>" + d.color.name + " (" + d.strips.length + ")</span>";
	})
	.each(function(d) {
		$("#collapser" + d.id).click(function() {
			var collapseDiv = d3.select("#collapse" + d.id);
			if (collapseDiv.style("display") === "block") {
				// collapse
				collapseDiv.style("display", "none");
				d3.select(this).select("i").classed("fa-caret-right", true).classed("fa-caret-down", false);
			} else {
				// open up
				collapseDiv.style("display", "block");
				d3.select(this).select("i").classed("fa-caret-down", true).classed("fa-caret-right", false);
			}
		});
	})
	.on("mouseover", function(d) {
		if (new Date() - mostRecentDrag > 100) {
			emphasizeStrips(_.pluck(d.strips, "node"), d.color.hex);
		}
	})
	.on("mouseout", function() {
		if (new Date() - mostRecentDrag > 100) {
			colorAllStrips();
		}
	});

	var collapseDiv = update.append("div").style("display", function(d) {
		return _.contains(collapsedColorSlots, d) ? "none" : "block";
	}).attr("id", function(d) { return "collapse" + d.id; })
		.append("ul").classed("strip-table-ul", true);

	collapseDiv.each(function(d) {
		d3.select(this).selectAll("li").data(d.strips)
		.enter().append("li").classed("strip-table-li", true)
		.style("cursor", "drag")
		.html(function(d, i) { return "<a class='strip-table-x'><i class='fa fa-times'></i></a> Strip #" +
			d.node.__data__.id; })
		.on("mouseover", function(d1) {
			if (new Date() - mostRecentDrag > 100) {
				emphasizeStrips([d1.node], this.parentNode.__data__.color.hex);
			}
		})
		.on("mouseout", function() {
			if (new Date() - mostRecentDrag > 100) {
				colorAllStrips();
			}
		});

		d3.select(this).selectAll("li").selectAll("a")
		.on("click", function(d) {
			var parentArray = this.parentNode.parentNode.parentNode.__data__.strips;
			var thisStrip = this.parentNode.__data__;
			var thisStripIndex = _.findIndex(parentArray, function(s) {
				return s === thisStrip;
			});
			parentArray.splice(thisStripIndex, 1);
			if (parentArray.length === 0) {
				d3.select(this.parentNode.parentNode.parentNode.parentNode).remove();
			} else {
				d3.select(this.parentNode.parentNode.parentNode.parentNode).select(".colorLabel")
				.select("span").text(function(d) { return d.color.name + " (" + d.strips.length + ")"; });
				d3.select(this.parentNode).remove();
			}
			colorMap = _.filter(colorMap, function(c) {
				return c.strips.length > 0;
			});
			d3.selectAll([thisStrip.node]).style("fill", "gainsboro");
			colorAllStrips();
		});
	});
	$(".strip-table-ul").sortable({
		connectWith: 'strip-table-ul',
		hoverClass: 'hovered-li'
	}).bind('sortupdate', function(e, ui) {
		var startParentArray = ui.startparent[0].__data__.strips;
		var endParentArray = ui.endparent[0].__data__.strips;
		startParentArray.splice(ui.oldElementIndex, 1);
		endParentArray.splice(ui.elementIndex, 0, ui.item[0].__data__);
		d3.select(ui.endparent[0].parentNode.parentNode).select(".colorLabel")
		.select("span").text(function(d) { return d.color.name + " (" + d.strips.length + ")"; });
		if (ui.startparent[0].__data__.strips.length === 0) {
			d3.select(ui.startparent[0].parentNode.parentNode).remove();
		} else {
			d3.select(ui.startparent[0].parentNode.parentNode).select(".colorLabel")
			.select("span").text(function(d) { return d.color.name + " (" + d.strips.length + ")"; });
		}
		colorMap = _.filter(colorMap, function(c) {
			return c.strips.length > 0;
		});
		mostRecentDrag = new Date();
		emphasizeStrips([ui.item[0].__data__.node], ui.endparent[0].__data__.color.hex);
	});
};

var validateStripFormat = function(strips) {
	var isNonEmptyArray = function(p) {
		return p instanceof Array && p.length > 0;
	};

	return isNonEmptyArray(strips) && _.every(strips, function(strip) {
		return isNonEmptyArray(strip) && _.every(strip, function(segment) {
			return isNonEmptyArray(segment) && _.every(segment, function(space) {
				return typeof space === "number";
			});
		});
	});
};

var generateCustomStrip = function() {
	var stripData = JSON.parse(d3.select("#customStripJson").node().value);
	if (validateStripFormat(stripData)) {
		stripSvgInput = stripData;
		downloadStripsClick({strips: _.map(stripData, function(d) { return {lengths: d}; })}, "custom.svg");
	} else {
		console.error("Invalid strip format: ", stripData);
		bootbox.alert({
			title: "Error",
			message: "<p>Unable to parse input as strip:</p><pre>" + d3.select("#customStripJson").node().value + "</pre><p>Please see <a href='docs.html#jsonStripGen' target='_blank'>the docs</a> for more details on the format required.</p>"
		});
	}
};

// incrementing ctr for assigning unique groupIDs for color map
var ctr = (function() {
	var i = 0;
	return function() {
		return i++;
	};
})();

// assign color to relevant strip
var assignStripColor = function(node, strip, color, patternList) {
	d3.selectAll([node]).style("fill", color).attr("assignedColor", true);

	// add to colorMap if doesn't exist
	color = color.toUpperCase();

	if (_.all(colorMap, function(c) {
		return c.color.hex !== color;
	})) {
		var hex = color.substring(1).toUpperCase();
		// use name from strip colors if it exists
		// otherwise custom color, use hex as name
		var exists = _.find(flatColorPalette, function(c) {
			return c.hex === hex;
		});
		var colorName = exists ? exists.name : color;
		var colorId = exists ? exists.name.replace(/ /g, '_').toLowerCase() : hex;
		colorMap.push({id: ctr(), color: {hex: color, name: colorName, id: colorId}, strips:[]});
	}

	_.each(colorMap, function(c) {
		if (c.color.hex !== color) {
			_.remove(c.strips, function(strip) {
				return strip.node === node;
			});
		} else if (!_.find(c.strips, function(strip) { return strip.node === node; })) {
			c.strips.push({
				lengths: strip,
				node: node,
				patternList: patternList
			});
			node.__data__.colorMapPtr = _.last(c.strips);
		}
	});

	colorMap = _.filter(colorMap, function(c) {
		return c.strips.length > 0;
	});
};