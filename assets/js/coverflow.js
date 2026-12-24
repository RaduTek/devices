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
        var size, stageWidth, thumbRange;

        function createItem(index) {
            var device = devices[index];
            var $item = $("<a class='coverflow-item' tabindex='-1' draggable='false'></a>").attr("href", device.url);
            var $image = $("<span class='coverflow-image'></span>");
            var $shade = $("<span class='coverflow-shade'></span>");
            var img = new Image();

            img.onload = function () {
                // Fit in the square: centered horizontally, on the bottom edge
                var longest = Math.max(img.width, img.height) || 1;
                var width = img.width / longest * 100;
                var box = { width: width + "%", height: img.height / longest * 100 + "%", left: (100 - width) / 2 + "%" };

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
            return { $element: $item, element: $item[0], $shade: $shade, visible: true };
        }

        function placeItem(item, offset) {
            var side = clamp(offset, -1, 1);
            var distance = Math.abs(side);
            var style = item.element.style;
            var x, scale;

            style.zIndex = 1000 - Math.round(Math.abs(offset) * 5);
            item.$shade.css("opacity", distance * 0.4);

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

        function render() {
            var spacing = transformName ? SPACING : FLAT_SPACING;
            var reach = Math.ceil(stageWidth / 2 / (size * spacing)) + 1;
            var index = clamp(Math.round(position), 0, last);
            var i, visible;

            for (i = 0; i <= last; i++) {
                visible = Math.abs(i - position) <= reach;
                if (visible && !items[i]) {
                    items[i] = createItem(i);
                }
                if (items[i]) {
                    if (items[i].visible !== visible) {
                        items[i].visible = visible;
                        items[i].element.style.display = visible ? "" : "none";
                    }
                    if (visible) {
                        placeItem(items[i], i - position);
                    }
                }
            }

            $thumb[0].style.left = (last ? position / last * thumbRange : 0) + "px";
            if (index !== current) {
                current = index;
                updateCaption(devices[index]);
            }
        }

        function updateCaption(device) {
            var meta = [device.manufacturer, device.type];
            if (device["release-date"]) {
                meta.push(String(device["release-date"]).substr(0, 4));
            }
            $title.text(device.title).attr("href", device.url);
            $meta.text($.grep(meta, function (value) { return !!value; }).join(" \u00b7 "));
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

            if (position !== target) {
                requestFrame(frame);
            } else {
                animating = false;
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

            var trackWidth = $track.width();
            var thumbWidth = Math.max(44, Math.round((trackWidth - 4) * 9 / (devices.length + 8)));
            $thumb.width(thumbWidth);
            thumbRange = trackWidth - $thumb.outerWidth(true);
            render();
        }

        function pointerX(event) {
            var original = event.originalEvent || event;
            var touch = original.touches && original.touches[0];
            return touch ? touch.pageX : event.pageX;
        }

        // Calls move(x) until the mouse button or finger is released, then end()
        function trackPointer(event, move, end) {
            var touch = event.type === "touchstart";
            var events = touch ? { move: "touchmove", end: "touchend touchcancel" } : { move: "mousemove", end: "mouseup" };

            function onMove(moveEvent) {
                move(pointerX(moveEvent));
            }

            function onEnd() {
                $document.off(events.move, onMove).off(events.end, onEnd);
                end();
            }

            $document.on(events.move, onMove).on(events.end, onEnd);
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

            var x = pointerX(event);
            var onThumb = event.target === $thumb[0];
            var trackLeft = $track.offset().left + $track[0].clientLeft;
            var grab = onThumb ? x - trackLeft - $thumb.position().left : $thumb.outerWidth(true) / 2;

            function move(pageX) {
                scrollTo((pageX - grab - trackLeft) / (thumbRange || 1) * last);
            }

            $root.addClass("coverflow-dragging");
            if (!onThumb) {
                move(x);
            }
            trackPointer(event, move, function () {
                $root.removeClass("coverflow-dragging");
                step(0);
            });
        });

        // Covers: drag or swipe to scroll
        $stage.on("mousedown touchstart", function (event) {
            if (!isPrimary(event)) {
                return;
            }
            var startX = pointerX(event);
            var startTarget = target;
            var lastX = startX;
            var lastTime = now();
            var velocity = 0;
            suppressClick = false;

            trackPointer(event, function (x) {
                var time = now();
                if (!suppressClick && Math.abs(x - startX) < DRAG_THRESHOLD) {
                    return;
                }
                suppressClick = true;
                velocity = (x - lastX) / Math.max(time - lastTime, 1);
                lastX = x;
                lastTime = time;
                scrollTo(startTarget - (x - startX) / (size * 0.4));
            }, function () {
                focusOn($thumb);
                if (suppressClick) {
                    // Keep going after a flick, unless the pointer stopped first
                    if (now() - lastTime < 80) {
                        target = clamp(target - velocity * 250 / (size * 0.4), 0, last);
                    }
                    step(0);
                }
            });
        });

        // The center cover opens the device, the others move to the center
        $stage.on("click", ".coverflow-item", function (event) {
            var index = $(this).data("index");
            if (suppressClick) {
                suppressClick = false;
                event.preventDefault();
            } else if (index !== Math.round(target) && !(event.ctrlKey || event.metaKey || event.shiftKey)) {
                event.preventDefault();
                scrollTo(index);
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

        $root.find(".coverflow-prev").on("click", function () { step(-1); });
        $root.find(".coverflow-next").on("click", function () { step(1); });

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
