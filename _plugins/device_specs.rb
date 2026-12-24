# Filters used by the device page layout:
#   page | device_highlights         short values for the tiles at the top of the page,
#                                    as an array of { label, value, detail }
#   page | related_devices: limit    other devices of the same brand, then of the same manufacturer
# and by the summary page:
#   site.devices | spec_totals       display pixels, RAM and storage of all devices added up,
#                                    in the same format, with the number of devices counted as detail
module DeviceSpecs
    # Size at the start of a spec, "2 GB" or "4 GB + 8 GB"
    SIZE = /\A\d+(\.\d+)? ?[MGT]B( \+ \d+ ?[MGT]B)*/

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

        # Devices without the spec are left out, the detail says how many were counted
        def spec_totals(devices)
            specs = ->(key) { devices.map { |device| current_part(device[key]) } }
            [
                total("Pixels", specs["spec-display"].map { |text| pixel_count(text) }) { |sum| format_pixels(sum) },
                total("RAM", specs["spec-ram"].map { |text| megabytes(text, 1024) }) { |sum| format_size(sum, 1024) },
                total("Storage", specs["spec-storage"].map { |text| megabytes(text, 1000) }) { |sum| format_size(sum, 1000) }
            ]
        end

        private

        def total(label, values)
            known = values.compact
            highlight(label, yield(known.sum), "from #{known.size} of #{values.size} devices")
        end

        # "9.7\" 768x1024 IPS LCD" -> 786432
        def pixel_count(text)
            size = text.match(/(\d{3,4})x(\d{3,4})/)
            size && size[1].to_i * size[2].to_i
        end

        # "4 GB + 8 GB SSD" -> 12000, with 1000 MB in a GB
        def megabytes(text, base)
            sizes = text[SIZE].to_s.scan(/(\d+(?:\.\d+)?) ?([MGT])B/)
            return if sizes.empty?
            sizes.sum { |number, unit| number.to_f * base**"MGT".index(unit) }
        end

        def format_pixels(count)
            "#{(count / 1_000_000.0).round(1)} million"
        end

        def format_size(megabytes, base)
            power = [2, 1].find { |exponent| megabytes >= base**exponent } || 0
            number = (megabytes / base.to_f**power).round(power == 2 ? 2 : 1)
            "#{number.to_s.delete_suffix(".0")} #{"MGT"[power]}B"
        end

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
            size = line[SIZE]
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
