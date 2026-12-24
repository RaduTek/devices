// Full screen gallery for the images on the device page, opened by clicking one of them.
// Kept to ES3 and jQuery 1.x so that it also runs in old browsers.
(function ($) {
    var SWIPE = 50; // in px, shorter movements don't change the image
    var DRAG_THRESHOLD = 6; // in px, shorter movements count as a click
    var TOUCH_THRESHOLD = 12; // the same for fingers, which are less steady
    var MAX_ZOOM = 4; // relative to the fitted size; large images can always reach their original size
    var ANIMATION = 250; // in ms, slightly longer than the animations in devices.css

    var GHOST_CLICK = 700; // in ms, clicks this soon after a tap come from the same tap

    function now() {
        return new Date().getTime();
    }

    // Old browsers have no visualViewport, but their window gets smaller when zooming in
    function isPageZoomed() {
        var scale = window.visualViewport ? window.visualViewport.scale :
            document.documentElement.clientWidth / window.innerWidth;
        return scale > 1.01;
    }

    // Runs the callback after the CSS animation of the element, immediately in browsers without animations
    function afterAnimation($element, callback) {
        var name = $element.css("animation-name");
        if (name && name !== "none") {
            setTimeout(callback, ANIMATION);
        } else {
            callback();
        }
    }

    // The middle of the first two fingers, and the distance between them
    function middle(touches) {
        var a = touches[0];
        var b = touches[1] || a;
        var x = a.clientX - b.clientX;
        var y = a.clientY - b.clientY;
        return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, distance: Math.sqrt(x * x + y * y) };
    }

    function farApart(a, b, threshold) {
        return Math.abs(a.x - b.x) > threshold || Math.abs(a.y - b.y) > threshold;
    }

    $(function () {
        var $photos = $("#device-photos");
        var $links = $photos.find("a");
        var title = $photos.attr("data-title");
        var many = $links.length > 1;
        var $window = $(window);
        var $gallery = null;
        var $slide = null; // has the image on screen, null while loading
        var $image, $message, $caption, $zoom;
        var current = 0;
        var request = 0; // changes with each image shown, to ignore the ones that load too late
        var loaded = null; // the image on screen
        var zoom = 1; // relative to the fitted size
        var pan = { x: 0, y: 0 }; // from the center of the screen to the center of the image
        var opener = null;
        var touch = null;
        var lastTap = 0;
        var drag = null;
        var dragged = false; // the click after dragging doesn't count

        // The size at which the whole image is visible, never larger than the original
        function fittedScale() {
            var width = $gallery.width();
            var side = many && width > 600 ? 56 : 8; // room for the arrows, which lie over the image on narrow screens
            var scale = Math.min(1, (width - 2 * side) / loaded.width, ($gallery.height() - 104) / loaded.height);
            return Math.max(scale, 0.01);
        }

        // Without empty space at the edges, or centered if the image is smaller than the screen
        function limit(offset, size, available) {
            var most = Math.max(0, (size - available) / 2);
            return Math.max(-most, Math.min(most, offset));
        }

        function place() {
            var width, height, scale;
            if (!loaded) {
                return;
            }
            scale = fittedScale() * zoom;
            width = loaded.width * scale;
            height = loaded.height * scale;
            pan.x = limit(pan.x, width, $gallery.width());
            pan.y = limit(pan.y, height, $gallery.height());
            $image.css({
                width: Math.round(width),
                height: Math.round(height),
                left: Math.round(($gallery.width() - width) / 2 + pan.x),
                top: Math.round(($gallery.height() - height) / 2 + pan.y)
            });
        }

        function moveBy(x, y) {
            pan.x += x;
            pan.y += y;
            place();
        }

        function setZoom(value) {
            var label = value > 1 ? "Zoom out" : "Zoom in";
            zoom = value;
            $gallery.toggleClass("gallery-zoomed", zoom > 1);
            $zoom.attr({ title: label, "aria-label": label }).text(zoom > 1 ? "\u2212" : "+");
        }

        // Keeps the given point of the screen in place, the center by default
        function zoomTo(value, x, y) {
            var ratio;
            if (!loaded) {
                return;
            }
            value = Math.max(1, Math.min(Math.max(MAX_ZOOM, 1 / fittedScale()), value));
            ratio = value / zoom;
            x = x === undefined ? 0 : x - $gallery.width() / 2;
            y = y === undefined ? 0 : y - $gallery.height() / 2;
            pan.x = x - (x - pan.x) * ratio;
            pan.y = y - (y - pan.y) * ratio;
            setZoom(value);
            place();
        }

        // To the original size, if that's a reasonable step
        function toggleZoom(x, y) {
            if (loaded) {
                zoomTo(zoom > 1 ? 1 : Math.min(MAX_ZOOM, Math.max(2, 1 / fittedScale())), x, y);
            }
        }

        function load(index, done) {
            var img = new Image();
            img.onload = function () { done(img); };
            img.onerror = function () { done(null); };
            img.src = $links[index].href;
        }

        // The direction is 1 for the next image, -1 for the previous one, and 0 for no animation
        function show(index, direction) {
            var $old = $slide;
            var id = ++request;
            current = (index + $links.length) % $links.length;
            index = current;
            $slide = null;
            loaded = null;
            drag = null;
            pan = { x: 0, y: 0 };
            setZoom(1);
            if ($old) {
                $old.removeClass("gallery-from-left gallery-from-right")
                    .addClass(direction > 0 ? "gallery-to-left" : "gallery-to-right");
                afterAnimation($old, function () { $old.remove(); });
            }
            $message.text("Loading...").show();
            $caption.text(title + (many ? " (" + (index + 1) + " of " + $links.length + ")" : ""));

            load(index, function (img) {
                if (!$gallery || request !== id) {
                    return; // closed or changed in the meantime
                }
                if (!img) {
                    $message.text("The image could not be loaded");
                    return;
                }
                loaded = img;
                $message.hide();
                $image = $("<img class='gallery-image'>").attr({ src: img.src, alt: $links.eq(index).find("img").attr("alt") || "" });
                $slide = $("<div class='gallery-slide'></div>").append($image);
                if (direction) {
                    $slide.addClass(direction > 0 ? "gallery-from-right" : "gallery-from-left");
                }
                place();
                $gallery.prepend($slide); // below the buttons
                if (many) {
                    load((index + 1) % $links.length, $.noop); // the next one, in advance
                }
            });
        }

        // Taps are handled when the finger is lifted, but some browsers still send the click
        function isGhostClick(event) {
            return !!event.originalEvent && now() - lastTap < GHOST_CLICK;
        }

        function button(name, label, text, action) {
            return $("<button type='button' class='gallery-button'></button>").addClass("gallery-" + name)
                .attr({ title: label, "aria-label": label }).text(text)
                .click(function (event) {
                    event.stopPropagation();
                    if (!isGhostClick(event)) {
                        action();
                    }
                });
        }

        function previous() {
            show(current - 1, -1);
        }

        function next() {
            show(current + 1, 1);
        }

        function close() {
            var $closing = $gallery.addClass("gallery-closing");

            $closing.find("*").addBack().off();
            $gallery = null;
            $slide = null;
            loaded = null;
            touch = null;
            drag = null;
            $(document).off(".gallery");
            $window.off(".gallery");
            opener.focus();

            afterAnimation($closing, function () {
                $closing.remove();
                if (!$gallery) { // not opened again during the fade
                    $("html").removeClass("gallery-open");
                }
            });
        }

        function onKey(event) {
            var $buttons, index;
            if (event.altKey || event.ctrlKey || event.metaKey) {
                return;
            }
            if (event.which === 27) {
                close();
            } else if (zoom > 1 && event.which >= 37 && event.which <= 40) {
                // The arrow keys move around the zoomed image
                moveBy(event.which === 37 ? 80 : event.which === 39 ? -80 : 0,
                    event.which === 38 ? 80 : event.which === 40 ? -80 : 0);
            } else if (many && event.which === 37) {
                previous();
            } else if (many && event.which === 39) {
                next();
            } else if (event.which === 187 || event.which === 61 || event.which === 107) { // +
                zoomTo(zoom * 1.5);
            } else if (event.which === 189 || event.which === 173 || event.which === 109) { // -
                zoomTo(zoom / 1.5);
            } else if (event.which === 48 || event.which === 96) { // 0
                zoomTo(1);
            } else if (event.which === 9) {
                // Keep the focus inside
                $buttons = $gallery.find("button");
                index = $buttons.index(document.activeElement) + (event.shiftKey ? -1 : 1);
                $buttons.eq(index % $buttons.length).focus();
            } else {
                return;
            }
            event.preventDefault();
        }

        // On the image, zooms in or out. Next to it, closes the gallery.
        function press(target, x, y) {
            if ($(target).is(".gallery-image")) {
                toggleZoom(x, y);
            } else {
                close();
            }
        }

        // One finger changes the image, or moves around the zoomed one. Two fingers zoom.
        function onTouch(event) {
            var touches = event.originalEvent.touches;
            var last = touch;
            var point, $button, x, y;
            if (event.type === "touchstart") {
                if (isPageZoomed()) {
                    touch = null; // leave the gestures to the browser
                    return;
                }
                point = middle(touches);
                if (!touch || touches.length === 1) {
                    touch = { start: point, moved: false, pinch: false };
                }
                touch.last = point;
                touch.pinch = touch.pinch || touches.length > 1;
            } else if (!touch) {
                return;
            } else if (event.type === "touchmove") {
                // Browsers without touch-action would start to scroll or zoom the page, and iOS stops
                // sending events and running scripts while it does. Has to be done from the first move.
                event.preventDefault();
                point = middle(touches);
                touch.moved = touch.moved || touch.pinch || farApart(point, touch.start, TOUCH_THRESHOLD);
                if (zoom > 1) {
                    moveBy(point.x - touch.last.x, point.y - touch.last.y);
                }
                if (touches.length > 1 && touch.last.distance) {
                    zoomTo(zoom * point.distance / touch.last.distance, point.x, point.y);
                }
                touch.last = point;
            } else if (touches.length) {
                touch.last = middle(touches); // continue with the other finger
            } else {
                touch = null;
                if (event.type === "touchcancel") {
                    return;
                }
                event.preventDefault(); // no click
                lastTap = now();
                x = event.originalEvent.changedTouches[0].clientX - last.start.x;
                y = event.originalEvent.changedTouches[0].clientY - last.start.y;
                if (last.pinch) {
                    if (zoom < 1.1) {
                        zoomTo(1); // almost there, and swiping only works at the fitted size
                    }
                } else if (!last.moved) {
                    // A tap, without waiting for the click
                    $button = $(event.target).closest("button");
                    if ($button.length) {
                        $button.triggerHandler("click");
                    } else {
                        press(event.target, last.start.x, last.start.y);
                    }
                } else if (many && zoom === 1 && Math.abs(x) > SWIPE && Math.abs(x) > Math.abs(y)) {
                    (x > 0 ? previous : next)();
                }
            }
        }

        function onWheel(event) {
            var wheel = event.originalEvent;
            var delta = wheel.deltaY * (wheel.deltaMode ? 33 : 1); // some browsers count lines
            delta = Math.max(-150, Math.min(150, delta));
            event.preventDefault();
            // Pinching on a touchpad sends small steps, with Ctrl
            zoomTo(zoom * Math.pow(2, -delta / (wheel.ctrlKey ? 75 : 300)), wheel.clientX, wheel.clientY);
        }

        function onMouseDown(event) {
            dragged = false;
            if (event.which === 1 && zoom > 1 && $(event.target).is(".gallery-image")) {
                drag = { start: { x: event.clientX, y: event.clientY }, last: { x: event.clientX, y: event.clientY } };
                event.preventDefault(); // don't drag the image file
            }
        }

        function onMouseMove(event) {
            var point = { x: event.clientX, y: event.clientY };
            if (drag && event.originalEvent && event.originalEvent.buttons === 0) {
                drag = null; // released outside the window
            }
            if (drag && (dragged || farApart(point, drag.start, DRAG_THRESHOLD))) {
                dragged = true;
                moveBy(point.x - drag.last.x, point.y - drag.last.y);
                drag.last = point;
            }
        }

        function onClick(event) {
            if (dragged) {
                dragged = false;
            } else if (!isGhostClick(event)) {
                press(event.target, event.clientX, event.clientY);
            }
        }

        function open(index) {
            opener = $links[index];
            $message = $("<div class='gallery-message'></div>");
            $caption = $("<div class='gallery-caption' aria-live='polite'></div>");
            $gallery = $("<div class='gallery' role='dialog' aria-modal='true'></div>").attr("aria-label", title)
                .append($message, $caption);
            if (many) {
                $gallery.append(button("prev", "Previous image", "\u2039", previous), button("next", "Next image", "\u203a", next));
            }
            $zoom = button("zoom", "Zoom in", "+", function () { toggleZoom(); });
            $gallery.append($zoom, button("close", "Close", "\u00d7", close))
                .click(onClick)
                .on("mousedown", onMouseDown)
                .on("wheel", onWheel)
                .on("touchstart touchmove touchend touchcancel", onTouch)
                .appendTo("body");
            $("html").addClass("gallery-open");
            $(document).on("keydown.gallery", onKey)
                .on("mousemove.gallery", onMouseMove)
                .on("mouseup.gallery", function () { drag = null; });
            $window.on("resize.gallery orientationchange.gallery", place);
            $gallery.find(".gallery-close").focus();
            show(index, 0);
        }

        $links.click(function (event) {
            // Let the browser open the image in a new tab
            if (event.which > 1 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
                return;
            }
            event.preventDefault();
            open($links.index(this));
        });
    });
}(jQuery));
