# Filters used by the device page layout:
#   page | device_highlights         short values for the tiles at the top of the page,
#                                    as an array of { label, value, detail }
#   page | related_devices: limit    other devices of the same brand, then of the same manufacturer
module DeviceSpecs
    module Filters
        def device_highlights(device)
            [
                display_highlight(plain_spec(device["spec-display"])),
                cpu_highlight(plain_spec(device["spec-cpu"])),
                size_highlight("RAM", current_part(device["spec-ram"])),
                size_highlight("Storage", current_part(device["spec-storage"])),
                camera_highlight(plain_spec(device["spec-camera"])),
                battery_highlight(current_part(device["spec-battery"]))
            ].compact
        end

        def related_devices(device, limit)
            docs = @context.registers[:site].collections["devices"].docs
            docs = docs.select { |doc| doc.data["manufacturer"] == device["manufacturer"] }
            docs = docs.sort_by { |doc| [doc.data["brand"].to_s, doc.data["title"].to_s.downcase, doc.url] }

            # Start from the current device, so that each page shows different ones
            index = docs.index { |doc| doc.url == device["url"] } || 0
            others = docs.rotate(index).reject { |doc| doc.url == device["url"] }
            same_brand, rest = others.partition { |doc| doc.data["brand"].to_s == device["brand"].to_s }
            (same_brand + rest).first(limit)
        end

        private

        # Text of a spec, without Markdown links, list markers and HTML tags
        def plain_spec(value)
            return "" unless value.is_a?(String)
            value.gsub(/\[([^\]]*)\]\([^)]*\)/, '\1').gsub(/<[^>]*>/, "").gsub(/^\s*-\s+/, "").strip
        end

        # For upgraded parts, only the one in use: "Current: ..." or "Replacement: ..."
        def current_part(value)
            text = plain_spec(value)
            text[/^(?:Current|Replacement):\s*(.+)$/i, 1] || text
        end

        def highlight(label, value, detail = nil)
            { "label" => label, "value" => value, "detail" => detail.to_s.strip }
        end

        def display_highlight(text)
            size = text[/\d+(\.\d+)?"/]
            resolution = text[/\d{3,4}x\d{3,4}/]
            return if size.nil? && resolution.nil?
            size ? highlight("Display", size, resolution) : highlight("Display", resolution)
        end

        # "Intel Atom N270 @ 1.6 GHz", "Apple A5 (dual-core, 1.0 GHz)"
        def cpu_highlight(text)
            line = text.lines.first.to_s.strip
            name = line[/\A[^(@]+/].to_s.strip
            return if name.empty?
            highlight("CPU", name, line[/\d+(\.\d+)?(\/\d+)? ?[GM]Hz/].to_s.then { |clock| name.include?(clock) ? "" : clock })
        end

        # "2 GB DDR2 on-board", "4 GB + 8 GB SSD"
        def size_highlight(label, text)
            line = text.lines.first.to_s.strip
            size = line[/\A\d+(\.\d+)? ?[MGT]B( \+ \d+ ?[MGT]B)*/]
            return if size.nil?
            highlight(label, size, line[size.length..].sub(/\s*\(.*\)/, "")[/\A.*?(DDR\w*|SSD|HDD|DoM|flash)\b/i])
        end

        def camera_highlight(text)
            line = text.lines.grep(/rear/i).first || text
            megapixels = line[/\d+(\.\d+)? ?MP/]
            return if megapixels.nil?
            highlight("Camera", megapixels.sub(/ ?MP/, " MP"), line[/\d{3,4}p\b/])
        end

        def battery_highlight(text)
            capacity = text[/\d+(\.\d+)? ?(mAh|Wh)/]
            return if capacity.nil?
            highlight("Battery", capacity.sub(/ ?(mAh|Wh)/, ' \1'), text[/\d+[- ]cell/].to_s.tr("-", " "))
        end
    end
end

Liquid::Template.register_filter(DeviceSpecs::Filters)
