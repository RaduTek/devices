require "json"

# Generates /devices.json, a list with the front matter of every device, without the "spec-", "links",
# "image" and "gallery" keys.
# Each entry also has the "url" of the device page (including the baseurl), its tags as an array, the
# "thumbnail" of its image (URL, including the baseurl) and the "highlights" from the top of the device page, as a list of { label, value, detail }.
module DevicesJson
    class Generator < Jekyll::Generator
        safe true

        def generate(site)
            page = Jekyll::PageWithoutAFile.new(site, site.source, "", "devices.json")
            page.data.merge!("layout" => nil, "render_with_liquid" => false)
            page.content = JSON.pretty_generate(site.collections["devices"].docs.map { |device| entry(site, device) })
            site.pages << page
        end

        private

        # Read from the file, because device.data also has values added by Jekyll
        def entry(site, device)
            source = File.read(device.path, **Jekyll::Utils.merged_file_read_opts(site, {}))
            header = source[Jekyll::Document::YAML_FRONT_MATTER_REGEXP, 1]
            data = SafeYAML.load(header).reject { |key, _| %w[links image gallery].include?(key) || key.start_with?("spec-") }
            data.merge("url" => "#{site.baseurl}#{device.url}", "tags" => device.data["tags"],
                "thumbnail" => thumbnail(site, device), "highlights" => highlights.device_highlights(device.data))
        end

        def thumbnail(site, device)
            url = device.data["thumbnail_url"]
            url && "#{site.baseurl}#{Jekyll::URL.escape_path(url)}"
        end

        def highlights
            @highlights ||= Object.new.extend(DeviceSpecs::Filters)
        end
    end
end
