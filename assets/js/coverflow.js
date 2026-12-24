// Cover Flow viewer for the devices in devices.json.
// Kept to ES3 and jQuery 1.x so that it also runs in old browsers. Without
// 3D transforms, the covers are laid out flat instead.
(function ($) {
    var ANGLE = 62;           // rotation of the side covers, in degrees
    var SIDE_GAP = 0.68;      // from the center cover to the first side cover, in cover sizes
    var SPACING = 0.27;       // between side covers, in cover sizes
    var FLAT_SPACING = 0.45;
    var DEPTH = 0.45;         // how far back the side covers are, in cover sizes
    var EASE_TIME = 110;      // in ms, higher is slower
    var DRAG_THRESHOLD = 5;   // in px, shorter movements are clicks
    var TOUCH_THRESHOLD = 12; // the same for fingers, which are less steady
    var FLICK_TIME = 120;     // in ms, how much further a flick goes at its speed, higher is more inertia
    var FLICK_LIMIT = 5;      // in covers, the most a flick adds
    var LONG_PRESS = 500;     // in ms, longer touches are left to the browser, for its link menu
    var GHOST_CLICK = 700;    // in ms, how long after a tap its click could still arrive
    var SHADE_STEPS = 8;      // each change of the shade repaints the cover
    var CAPTION_DELAY = 300;  // in ms, how long the caption can lag behind while the covers move
    var PRELOAD = 5;          // covers prepared on each side of the visible ones
    var PRELOAD_CANVAS = 15;  // the same for covers drawn on a canvas
    var KEEP_CANVAS = 35;     // covers farther than this from the center one are removed, to free the memory
    var DRAW_INTERVAL = 150;  // in ms, between covers that have to be drawn while moving
    var CANVAS_SIZE = 512;    // longest side of the image on the canvas, in pixels
    var REFLECTION = 64;      // height of the reflection on the canvas, in px on the page, as in .coverflow-fade
    var BLACK_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=";
    var START = 0;            // first device shown, so that both sides have covers

    var requestFrame = window.requestAnimationFrame || window.webkitRequestAnimationFrame ||
        window.mozRequestAnimationFrame || function (callback) {
            return window.setTimeout(callback, 16);
        };

    // Name of the transform property, or null without support for 3D
    var transformName = (function () {
        var style = document.createElement("div").style;
        var names = [["perspective", "transform"], ["WebkitPerspective", "WebkitTransform"], ["MozPerspective", "MozTransform"]];
        for (var i = 0; i < names.length; i++) {
            if (names[i][0] in style && names[i][1] in style) {
                return names[i][1];
            }
        }
        return null;
    })();

    // On touch devices, each cover is drawn once on a canvas together with its reflection. Old ones take too long
    // to paint the images and gradients when a cover comes into view, which made the animation stutter.
    var useCanvas = !!transformName && "ontouchstart" in window && !!document.createElement("canvas").getContext;

    // Lets the stylesheet replace the border of the page container with a shadow
    if ("boxShadow" in document.createElement("div").style) {
        $("html").addClass("coverflow-box-shadow");
    }

    var reducedMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function now() {
        return new Date().getTime();
    }

    // Touch of a touch event, also for touchend, where it is no longer in the list of touches
    function touchOf(event) {
        var original = event.originalEvent;
        return original.touches && original.touches[0] || original.changedTouches && original.changedTouches[0];
    }

    // Calls action() on a click, or for touches as soon as the finger is lifted,
    // because old mobile browsers only send the click 300 ms later
    function onTap($element, action) {
        var start = null;
        var lastTap = 0;

        $element.on("touchstart", function (event) {
            var touch = touchOf(event);
            start = event.originalEvent.touches.length === 1 ? { x: touch.pageX, y: touch.pageY } : null;
        }).on("touchcancel", function () {
            start = null;
        }).on("touchend", function (event) {
            var touch = touchOf(event);
            if (start && Math.abs(touch.pageX - start.x) < TOUCH_THRESHOLD && Math.abs(touch.pageY - start.y) < TOUCH_THRESHOLD) {
                event.preventDefault(); // no click
                lastTap = now();
                action();
            }
            start = null;
        }).on("click", function () {
            if (now() - lastTap > GHOST_CLICK) {
                action();
            }
        });
    }

    // Focus without scrolling the page, where supported
    function focusOn($element) {
        try {
            $element[0].focus({ preventScroll: true });
        } catch (e) {
            $element.focus();
        }
    }

    // Fills the screen with the viewer, or only the window in browsers without the
    // Fullscreen API (such as Safari on the iPhone). Calls changed() after each switch.
    function setupFullscreen($root, changed) {
        var root = $root[0];
        var $button = $root.find(".coverflow-expand");
        var $placeholder = $("<div></div>");
        var request = root.requestFullscreen || root.webkitRequestFullscreen || root.webkitRequestFullScreen ||
            root.mozRequestFullScreen || root.msRequestFullscreen;
        var exit = document.exitFullscreen || document.webkitExitFullscreen || document.webkitCancelFullScreen ||
            document.mozCancelFullScreen || document.msExitFullscreen;
        var active = false;
        var inWindow = false;

        function update(value) {
            var label = value ? "Exit full screen" : "Full screen";
            active = value;
            $root.toggleClass("coverflow-fullscreen", value);
            $button.attr({ title: label, "aria-label": label });
            changed();
        }

        // Moved to the body meanwhile, because the page container clips its content
        function fillWindow(value) {
            if (inWindow === value) {
                return;
            }
            inWindow = value;
            if (value) {
                $placeholder.insertBefore($root);
                $root.appendTo(document.body);
            } else {
                $root.insertBefore($placeholder);
                $placeholder.detach();
            }
            $("html").toggleClass("coverflow-no-scroll", value);
            update(value);
        }

        $button.on("click", function () {
            var result;
            if (inWindow) {
                fillWindow(false);
            } else if (active) {
                exit.call(document);
            } else if (request && exit) {
                result = request.call(root);
                if (result && result["catch"]) {
                    result["catch"](function () {}); // handled by the error event
                }
            } else {
                fillWindow(true);
            }
        });

        $(document).on("fullscreenchange webkitfullscreenchange mozfullscreenchange MSFullscreenChange", function () {
            var element = document.fullscreenElement || document.webkitFullscreenElement ||
                document.webkitCurrentFullScreenElement || document.mozFullScreenElement || document.msFullscreenElement;
            if (active !== (element === root) && !inWindow) {
                update(element === root);
            }
        }).on("fullscreenerror webkitfullscreenerror mozfullscreenerror MSFullscreenError", function () {
            fillWindow(true);
        }).on("keydown", function (event) {
            if (inWindow && event.which === 27) {
                fillWindow(false);
            }
        });
    }

    // Devices whose value for the key is the given one, or has it in its list. All of them without a key.
    function filterDevices(devices, key, value) {
        return !key ? devices : $.grep(devices, function (device) {
            var actual = device[key];
            return $.isArray(actual) ? $.inArray(value, actual) !== -1 : String(actual) === value;
        });
    }

    function CoverFlow($root, devices) {
        var $document = $(document);
        var $stage = $root.find(".coverflow-stage");
        var $caption = $root.find(".coverflow-caption");
        var $title = $root.find(".coverflow-title");
        var $meta = $root.find(".coverflow-meta");
        var $track = $root.find(".coverflow-track");
        var $thumb = $root.find(".coverflow-thumb");

        var last = devices.length - 1;
        var items = [];           // created when they first come into view
        var position = Math.min(START, last);
        var target = position;
        var current = -1;
        var animating = false;
        var lastFrame = 0;
        var suppressClick = false;
        var lastTap = 0;
        var thumbX = null;
        var captionTime = 0;      // when the caption became outdated, or 0
        var preloadTimer = null;
        var lastDraw = 0;
        var size, stageWidth, thumbRange;

        function createItem(index) {
            var device = devices[index];
            var $item = $("<a class='coverflow-item' tabindex='-1' draggable='false'></a>").attr("href", device.url);
            var $image = $("<span class='coverflow-image'></span>");
            // An image of a single pixel does not need to be painted, only stretched
            var $shade = useCanvas ? $("<img class='coverflow-shade' alt='' draggable='false'>").attr("src", BLACK_PIXEL) :
                $("<span class='coverflow-shade'></span>");
            var img = new Image();
            var item = { $element: $item, element: $item[0], $shade: $shade, shade: 0, zIndex: null, visible: true, draw: null };

            img.onload = function () {
                // Fit in the square: centered horizontally, on the bottom edge
                var longest = Math.max(img.width, img.height) || 1;
                var width = img.width / longest * 100;
                var box = { width: width + "%", height: img.height / longest * 100 + "%", left: (100 - width) / 2 + "%" };

                if (useCanvas) {
                    item.draw = function () {
                        item.draw = null;
                        $image.css(box).append(drawCover(img, longest), $shade).appendTo($item);
                    };
                    if (item.visible && !animating) {
                        item.draw();
                    } else {
                        preload();
                    }
                    return;
                }

                $image.css(box).append(img, $shade).appendTo($item);
                if (transformName) {
                    $("<span class='coverflow-reflection'></span>").css(box)
                        .append($("<img alt='' draggable='false'>").attr("src", img.src), "<span class='coverflow-fade'></span>")
                        .appendTo($item);
                }
            };
            img.onerror = function () {
                $image.addClass("coverflow-missing").css({ width: "100%", height: "100%", left: 0 })
                    .append($("<span></span>").text(device.title), $shade).appendTo($item);
            };
            img.alt = device.title;
            img.draggable = false;
            img.src = device.url + "../" + (device.thumbnail || device.image);

            $item.data("index", index).appendTo($stage);
            if (useCanvas) {
                $item.attr("aria-label", device.title);
            }
            return item;
        }

        // Canvas with the image and the visible part of its reflection below, on the same scale
        function drawCover(img, longest) {
            var canvas = document.createElement("canvas");
            var context = canvas.getContext("2d");
            var scale = Math.min(1, CANVAS_SIZE / longest);
            var width = Math.max(1, Math.round(img.width * scale));
            var height = Math.max(1, Math.round(img.height * scale));
            var pixel = longest * scale / size; // canvas pixels in a px on the page
            var top = height + Math.max(1, Math.round(pixel));
            var reflection = Math.min(height, Math.round(REFLECTION * pixel));
            var fade;

            canvas.width = width;
            canvas.height = top + reflection;
            context.drawImage(img, 0, 0, width, height);

            context.save();
            context.beginPath();
            context.rect(0, top, width, reflection);
            context.clip();
            context.translate(0, top + height);
            context.scale(1, -1);
            context.drawImage(img, 0, 0, width, height);
            context.restore();

            fade = context.createLinearGradient(0, top, 0, top + REFLECTION * pixel);
            fade.addColorStop(0, "rgba(0, 0, 0, 0.68)");
            fade.addColorStop(1, "#000");
            context.fillStyle = fade;
            context.fillRect(0, top, width, reflection);

            canvas.className = "coverflow-canvas";
            canvas.style.height = canvas.height / height * 100 + "%";
            return canvas;
        }

        // Draws the loaded cover nearest to the center that is not drawn yet. Returns false if there is none.
        function drawNext(visibleOnly) {
            var center = Math.round(position);
            var nearest = null;
            var distance = Infinity;
            var i;
            for (i = 0; i <= last; i++) {
                if (items[i] && items[i].draw && (items[i].visible || !visibleOnly) && Math.abs(i - center) < distance) {
                    nearest = items[i];
                    distance = Math.abs(i - center);
                }
            }
            if (nearest) {
                nearest.draw();
            }
            return !!nearest;
        }

        function removeDistant() {
            var i;
            for (i = 0; i <= last; i++) {
                if (items[i] && !items[i].visible && Math.abs(i - position) > KEEP_CANVAS) {
                    items[i].$element.find("canvas").attr({ width: 0, height: 0 }); // iOS is slow to free them
                    items[i].$element.remove();
                    items[i] = null;
                }
            }
        }

        // Styles that repaint the cover are only written when they change
        function placeItem(item, offset, zIndex) {
            var side = clamp(offset, -1, 1);
            var distance = Math.abs(side);
            var style = item.element.style;
            var shade = Math.round(distance * SHADE_STEPS) / SHADE_STEPS * 0.4;
            var x, scale;

            if (item.zIndex !== zIndex) {
                item.zIndex = style.zIndex = zIndex;
            }
            if (item.shade !== shade) {
                item.shade = shade;
                item.$shade.css("opacity", shade);
            }

            if (transformName) {
                x = (side * SIDE_GAP + (offset - side) * SPACING) * size;
                style[transformName] = "translateX(" + x.toFixed(2) + "px) perspective(" + size * 3 + "px) " +
                    "translateZ(" + (-distance * DEPTH * size).toFixed(2) + "px) rotateY(" + (-side * ANGLE).toFixed(2) + "deg)";
            } else {
                x = (side * SIDE_GAP + (offset - side) * FLAT_SPACING) * size;
                scale = 1 - distance * 0.35;
                style.width = style.height = Math.round(size * scale) + "px";
                style.marginLeft = Math.round(x - size * scale / 2) + "px";
                style.marginTop = Math.round(size * (1 - scale)) + "px";
            }
        }

        // How many covers fit on each side of the center one
        function getReach() {
            return Math.ceil(stageWidth / 2 / (size * (transformName ? SPACING : FLAT_SPACING))) + 1;
        }

        // Creates the next covers one by one while nothing moves, so that it is not done during the animation
        function preload() {
            if (preloadTimer !== null) {
                return;
            }
            preloadTimer = window.setTimeout(function () {
                preloadTimer = null;
                var center = Math.round(position);
                var reach = getReach();
                var i, index;

                if (animating) {
                    return; // started again when it ends
                }
                if (useCanvas) {
                    removeDistant();
                    if (drawNext()) {
                        preload();
                        return;
                    }
                }
                for (i = 1; i <= (useCanvas ? PRELOAD_CANVAS : PRELOAD) * 2; i++) {
                    // Alternates between the two sides, nearest first
                    index = center + (i % 2 ? 1 : -1) * (reach + Math.ceil(i / 2));
                    if (index >= 0 && index <= last && !items[index]) {
                        items[index] = createItem(index);
                        items[index].visible = false;
                        items[index].element.style.display = "none";
                        preload();
                        return;
                    }
                }
            }, 60);
        }

        function render() {
            var reach = getReach();
            var index = clamp(Math.round(position), 0, last);
            var i, visible, x;

            for (i = 0; i <= last; i++) {
                visible = Math.abs(i - position) <= reach;
                // On long jumps, skip the covers that are only passed by
                if (visible && !items[i] && (!useCanvas || !animating || Math.abs(i - target) <= reach + FLICK_LIMIT)) {
                    items[i] = createItem(i);
                }
                if (items[i]) {
                    if (items[i].visible !== visible) {
                        items[i].visible = visible;
                        items[i].element.style.display = visible ? "" : "none";
                    }
                    if (visible) {
                        // The left side rises towards the center one, which is the top of it, and is all above
                        // the right side. This way, only one cover changes when another becomes the center.
                        placeItem(items[i], i - position, i <= index ? last + 2 + i : last - i + 1);
                    }
                }
            }

            x = Math.round(last ? position / last * thumbRange : 0);
            if (x !== thumbX) {
                thumbX = x;
                if (transformName) {
                    $thumb[0].style[transformName] = "translate3d(" + x + "px, 0, 0)"; // no layout, unlike left
                } else {
                    $thumb[0].style.left = x + "px";
                }
            }

            // The new text needs a layout, so it waits until the covers have almost stopped
            if (index === current) {
                captionTime = 0;
            } else {
                captionTime = captionTime || now();
                if (Math.abs(target - position) < 0.05 || now() - captionTime >= CAPTION_DELAY) {
                    captionTime = 0;
                    current = index;
                    updateCaption(devices[index]);
                }
            }
        }

        // Changes the existing text node, instead of replacing it like text() does
        function setText(element, text) {
            if (element.firstChild) {
                element.firstChild.nodeValue = text;
            } else {
                $(element).text(text);
            }
        }

        function updateCaption(device) {
            var meta = [device.manufacturer, device.type];
            if (device["release-date"]) {
                meta.push(String(device["release-date"]).substr(0, 4));
            }
            setText($title[0], device.title);
            $title.attr("href", device.url);
            setText($meta[0], $.grep(meta, function (value) { return !!value; }).join(" \u00b7 "));
            $thumb.attr({ "aria-valuenow": current + 1, "aria-valuetext": device.title });
        }

        function frame() {
            var time = now();
            var elapsed = Math.min(time - lastFrame, 100);
            lastFrame = time;

            position += (target - position) * (1 - Math.exp(-elapsed / EASE_TIME));
            if (reducedMotion || Math.abs(target - position) < 0.002) {
                position = target;
            }
            render();
            if (useCanvas && time - lastDraw >= DRAW_INTERVAL && drawNext(true)) {
                lastDraw = time;
            }

            if (position !== target) {
                requestFrame(frame);
            } else {
                animating = false;
                preload();
            }
        }

        function scrollTo(value) {
            target = clamp(value, 0, last);
            if (!animating && target !== position) {
                animating = true;
                lastFrame = now() - 16;
                requestFrame(frame);
            }
        }

        function step(count) {
            scrollTo(Math.round(target) + count);
        }

        function measure() {
            if (!$root.is(":visible")) {
                return;
            }

            // Clear the size set by the flat layout to get the one from the stylesheet
            var $probe = $("<span class='coverflow-item'></span>").appendTo($stage);
            size = $probe.width();
            $probe.remove();
            stageWidth = $stage.width();
            // With a fixed size and hidden overflow, new text only needs a layout of the caption, not of the page
            $caption.width(stageWidth - 30);

            var trackWidth = $track.width();
            var thumbWidth = Math.max(44, Math.round((trackWidth - 4) * 9 / (devices.length + 8)));
            $thumb.width(thumbWidth);
            thumbRange = trackWidth - $thumb.outerWidth(true);
            render();
            preload();
        }

        function pointerPoint(event) {
            var point = event.type.indexOf("touch") === 0 ? touchOf(event) : event;
            return { x: point.pageX, y: point.pageY };
        }

        // Calls move(point, event) until the mouse button or finger is released, then end(event).
        // Stops without calling end if move returns false.
        function trackPointer(event, move, end) {
            var touch = event.type === "touchstart";
            var events = touch ? { move: "touchmove", end: "touchend touchcancel" } : { move: "mousemove", end: "mouseup" };
            // Touch events stay with the element. On the document, browsers would ignore preventDefault().
            var $target = touch ? $(event.currentTarget) : $document;

            function stop() {
                $target.off(events.move, onMove).off(events.end, onEnd);
            }

            function onMove(moveEvent) {
                if (move(pointerPoint(moveEvent), moveEvent) === false) {
                    stop();
                }
            }

            function onEnd(endEvent) {
                stop();
                end(endEvent);
            }

            $target.on(events.move, onMove).on(events.end, onEnd);
        }

        function isPrimary(event) {
            return event.type === "touchstart" ? event.originalEvent.touches.length === 1 : event.which === 1;
        }

        // Pressing anything in the viewer keeps the focus on the scroll bar, for the keyboard navigation
        $root.on("mousedown", function (event) {
            event.preventDefault();
            focusOn($thumb);
        });

        // Scroll bar: drag the thumb, or press the track to jump there
        $track.on("mousedown touchstart", function (event) {
            if (!isPrimary(event)) {
                return;
            }
            event.preventDefault();
            focusOn($thumb);

            var x = pointerPoint(event).x;
            var onThumb = event.target === $thumb[0];
            var trackLeft = $track.offset().left + $track[0].clientLeft;
            var grab = onThumb ? x - trackLeft - $thumb.position().left : $thumb.outerWidth(true) / 2;

            function move(point) {
                scrollTo((point.x - grab - trackLeft) / (thumbRange || 1) * last);
            }

            $root.addClass("coverflow-dragging");
            if (!onThumb) {
                move({ x: x });
            }
            trackPointer(event, move, function () {
                $root.removeClass("coverflow-dragging");
                step(0);
            });
        });

        // The center cover opens the device, the others move to the center.
        // Returns false if the cover is the center one.
        function moveToCenter(item) {
            var index = $(item).data("index");
            if (index === Math.round(target)) {
                return false;
            }
            scrollTo(index);
            return true;
        }

        // Covers: drag or swipe to scroll
        $stage.on("mousedown touchstart", function (event) {
            if (!isPrimary(event)) {
                return;
            }
            var touch = event.type === "touchstart";
            var threshold = touch ? TOUCH_THRESHOLD : DRAG_THRESHOLD;
            var start = pointerPoint(event);
            var startTime = now();
            var startTarget = target;
            var moves = [];       // of the last 100 ms, for the speed of a flick
            var item = $(event.target).closest(".coverflow-item")[0];
            suppressClick = false;

            trackPointer(event, function (point, moveEvent) {
                var time = now();
                var distanceX = Math.abs(point.x - start.x);
                var distanceY = Math.abs(point.y - start.y);

                if (touch) {
                    if (!suppressClick && (moveEvent.originalEvent.touches.length > 1 ||
                            distanceY > distanceX && distanceY >= threshold)) {
                        return false; // zooming or scrolling the page
                    }
                    // Browsers without touch-action would start to scroll the page, and iOS stops
                    // sending events and running scripts while it does. Has to be done from the first move.
                    if (suppressClick || distanceX >= distanceY) {
                        moveEvent.preventDefault();
                    }
                }
                if (!suppressClick && distanceX < threshold) {
                    return;
                }
                suppressClick = true;
                moves.push({ x: point.x, time: time });
                while (time - moves[0].time > 100) {
                    moves.shift();
                }
                scrollTo(startTarget - (point.x - start.x) / (size * 0.4));
            }, function (endEvent) {
                var first = moves[0];
                var latest = moves[moves.length - 1];
                var velocity;

                focusOn($thumb);
                if (suppressClick) {
                    // Keep going after a flick, unless the pointer stopped first. The speed is an average,
                    // because the time between two single moves can be close to zero.
                    if (now() - latest.time < 80) {
                        velocity = (latest.x - first.x) / Math.max(latest.time - first.time, 16);
                        target = clamp(target - clamp(velocity * FLICK_TIME / (size * 0.4), -FLICK_LIMIT, FLICK_LIMIT), 0, last);
                    }
                    step(0);
                } else if (endEvent.type === "touchend" && item && now() - startTime < LONG_PRESS) {
                    // A tap, without waiting for the click
                    endEvent.preventDefault();
                    lastTap = now();
                    if (!moveToCenter(item)) {
                        window.location.href = item.href;
                    }
                }
            });
        });

        $stage.on("click", ".coverflow-item", function (event) {
            if (suppressClick || now() - lastTap < GHOST_CLICK) {
                suppressClick = false;
                event.preventDefault();
            } else if (!(event.ctrlKey || event.metaKey || event.shiftKey) && moveToCenter(this)) {
                event.preventDefault();
            }
        });

        // Horizontal wheel or trackpad only, vertical still scrolls the page
        var wheelTimer;
        $root.on("wheel", function (event) {
            var wheel = event.originalEvent;
            var delta = wheel.deltaX || (wheel.shiftKey ? wheel.deltaY : 0);
            if (!delta || Math.abs(delta) < Math.abs(wheel.deltaY) && !wheel.shiftKey) {
                return;
            }
            event.preventDefault();
            scrollTo(target + delta * (wheel.deltaMode === 1 ? 33 : 1) / 100);
            window.clearTimeout(wheelTimer);
            wheelTimer = window.setTimeout(function () { step(0); }, 150);
        });

        onTap($root.find(".coverflow-prev"), function () { step(-1); });
        onTap($root.find(".coverflow-next"), function () { step(1); });

        $root.on("keydown", function (event) {
            if (event.altKey || event.ctrlKey || event.metaKey) {
                return;
            }
            switch (event.which) {
                case 37: case 40: step(-1); break;
                case 39: case 38: step(1); break;
                case 33: step(-5); break;
                case 34: step(5); break;
                case 36: scrollTo(0); break;
                case 35: scrollTo(last); break;
                case 13:
                    if (event.target !== $thumb[0]) {
                        return; // a button or the title link
                    }
                    window.location.href = devices[Math.round(target)].url;
                    break;
                default: return;
            }
            event.preventDefault();
        });

        $root.toggleClass("coverflow-flat", !transformName);
        $root.toggleClass("coverflow-touch", "ontouchstart" in window);
        $thumb.attr("aria-valuemax", devices.length);
        $(window).on("resize", measure);
        setupFullscreen($root, function () {
            measure();
            focusOn($thumb);
        });
        measure();

        this.measure = measure;
    }

    // Runs right away instead of when the page is ready, so that a viewer left open
    // is there from the start. The script is included after its elements.
    (function () {
        var STORAGE_KEY = "coverflow";
        var $root = $("#coverflow");
        var $drawer = $("#coverflow-drawer");
        var $toggle = $("#coverflow-toggle");
        var $scroller = $("html, body"); // which of them scrolls depends on the browser
        var open = false;
        var loading = false;
        var viewer = null;

        // The devices are only loaded when the viewer is first opened
        function load(focus) {
            if (viewer || loading) {
                return;
            }
            loading = true;
            $.getJSON($root.attr("data-source")).done(function (devices) {
                devices = filterDevices(devices, $root.attr("data-filter-key"), $root.attr("data-filter-value"));
                if (!devices.length) {
                    $root.find(".coverflow-meta").text("There are no devices to show.");
                    return;
                }
                viewer = new CoverFlow($root, devices);
                if (open && focus) {
                    focusOn($root.find(".coverflow-thumb"));
                }
            }).fail(function () {
                $root.find(".coverflow-meta").text("The devices could not be loaded.");
            }).always(function () {
                loading = false;
            });
        }

        function setOpen(value) {
            open = value;
            $toggle.toggleClass("coverflow-toggle-open", open).attr("aria-expanded", String(open));
        }

        // Scrolls the page along with the opening drawer, if the viewer and its button would not
        // be fully in view. In a window too low for both, the top of the viewer comes first.
        function scrollIntoView(duration) {
            var $window = $(window);
            var current = $window.scrollTop();
            var top = $drawer.parent().offset().top;
            var bottom = top + $root.outerHeight() + $toggle.outerHeight() + 8;
            var position = Math.min(Math.max(current, bottom - $window.height()), top);

            if (Math.abs(position - current) >= 1) {
                $scroller.animate({ scrollTop: position }, duration);
                // Leave the scrolling to the user as soon as they start
                $window.one("wheel.coverflowScroll touchstart.coverflowScroll mousedown.coverflowScroll", stopScrolling);
            }
        }

        function stopScrolling() {
            $scroller.stop(true);
            $(window).off(".coverflowScroll");
        }

        $toggle.on("click", function () {
            var duration = reducedMotion ? 0 : 450;
            setOpen(!open);
            try {
                localStorage.setItem(STORAGE_KEY, open ? "open" : "closed");
            } catch (e) {
            }
            $drawer.stop(true);
            stopScrolling();

            // Only the height, slideDown and slideUp also animate the margins that hold the drawer
            // over the border of the page container, which moves its top edge
            if (open) {
                $drawer.animate({ height: "show" }, duration, function () {
                    focusOn($root.find(".coverflow-thumb"));
                });
                scrollIntoView(duration);
                if (viewer) {
                    viewer.measure(); // the window may have been resized while closed
                }
                load(true);
            } else {
                $drawer.animate({ height: "hide" }, duration);
            }
        });

        // Restore the state from the last visit, without the animation and without taking the focus
        try {
            setOpen(localStorage.getItem(STORAGE_KEY) === "open");
        } catch (e) {
        }
        if (open) {
            $drawer.show();
            load(false);
        }

        $(function () {
            if (viewer) {
                viewer.measure(); // the page may have got a scroll bar since
            }
        });
    })();
})(jQuery);
