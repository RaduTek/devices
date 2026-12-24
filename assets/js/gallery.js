// Full screen gallery for the images on the device page, opened by clicking one of them.
// Kept to ES3 and jQuery 1.x so that it also runs in old browsers.
(function ($) {
    var SWIPE = 50; // in px, shorter movements don't change the image

    $(function () {
        var $photos = $("#device-photos");
        var $links = $photos.find("a");
        var title = $photos.attr("data-title");
        var many = $links.length > 1;
        var $window = $(window);
        var $gallery = null;
        var $image, $message, $caption;
        var current = 0;
        var loaded = null; // the image on screen
        var opener = null;
        var touch = null;

        // Centered above the caption, never larger than the original
        function fit() {
            var width, height, scale, side;
            if (!loaded) {
                return;
            }
            width = $gallery.width();
            height = $gallery.height();
            side = many && width > 600 ? 56 : 8; // room for the arrows, which lie over the image on narrow screens
            scale = Math.min(1, (width - 2 * side) / loaded.width, (height - 104) / loaded.height);
            scale = Math.max(scale, 0.01);
            $image.css({
                width: Math.round(loaded.width * scale),
                height: Math.round(loaded.height * scale),
                left: Math.round((width - loaded.width * scale) / 2),
                top: Math.round((height - loaded.height * scale) / 2)
            });
        }

        function load(index, done) {
            var img = new Image();
            img.onload = function () { done(img); };
            img.onerror = function () { done(null); };
            img.src = $links[index].href;
        }

        function show(index) {
            current = (index + $links.length) % $links.length;
            index = current;
            loaded = null;
            $image.hide();
            $message.text("Loading...").show();
            $caption.text(title + (many ? " (" + (index + 1) + " of " + $links.length + ")" : ""));

            load(index, function (img) {
                if (!$gallery || current !== index) {
                    return; // closed or changed in the meantime
                }
                if (!img) {
                    $message.text("The image could not be loaded");
                    return;
                }
                loaded = img;
                $message.hide();
                $image.attr({ src: img.src, alt: $links.eq(index).find("img").attr("alt") }).show();
                fit();
                if (many) {
                    load((index + 1) % $links.length, $.noop); // the next one, in advance
                }
            });
        }

        function button(name, label, text, action) {
            return $("<button type='button' class='gallery-button'></button>").addClass("gallery-" + name)
                .attr({ title: label, "aria-label": label }).text(text)
                .click(function (event) {
                    event.stopPropagation();
                    action();
                });
        }

        function previous() {
            show(current - 1);
        }

        function next() {
            show(current + 1);
        }

        function close() {
            $gallery.remove();
            $gallery = null;
            loaded = null;
            $("html").removeClass("gallery-open");
            $(document).off(".gallery");
            $window.off(".gallery");
            opener.focus();
        }

        function onKey(event) {
            var $buttons, index;
            if (event.altKey || event.ctrlKey || event.metaKey) {
                return;
            }
            if (event.which === 27) {
                close();
            } else if (many && event.which === 37) {
                previous();
            } else if (many && event.which === 39) {
                next();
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

        function onTouch(event) {
            var touches = event.originalEvent.touches;
            var end;
            if (event.type === "touchstart") {
                // Not when zooming in, or moving around the zoomed page
                touch = touches.length === 1 && !(window.visualViewport && window.visualViewport.scale > 1.01) ?
                    { x: touches[0].clientX, y: touches[0].clientY } : null;
            } else if (touch) {
                end = event.originalEvent.changedTouches[0];
                end = { x: end.clientX - touch.x, y: end.clientY - touch.y };
                touch = null;
                if (many && Math.abs(end.x) > SWIPE && Math.abs(end.x) > Math.abs(end.y)) {
                    event.preventDefault(); // no click, which would close the gallery
                    (end.x > 0 ? previous : next)();
                }
            }
        }

        function open(index) {
            opener = $links[index];
            $image = $("<img class='gallery-image' alt=''>").click(function (event) { event.stopPropagation(); });
            $message = $("<div class='gallery-message'></div>");
            $caption = $("<div class='gallery-caption' aria-live='polite'></div>");
            $gallery = $("<div class='gallery' role='dialog' aria-modal='true'></div>").attr("aria-label", title)
                .append($image, $message, $caption);
            if (many) {
                $gallery.append(button("prev", "Previous image", "\u2039", previous), button("next", "Next image", "\u203a", next));
            }
            $gallery.append(button("close", "Close", "\u00d7", close))
                .click(close)
                .on("touchstart touchend", onTouch)
                .appendTo("body");
            $("html").addClass("gallery-open");
            $(document).on("keydown.gallery", onKey);
            $window.on("resize.gallery orientationchange.gallery", fit);
            $gallery.find(".gallery-close").focus();
            show(index);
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
