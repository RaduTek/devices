require "json"

# Generates /devices.json, a list with the front matter of every device, without the "spec-" and "links" keys.
# Each entry also has the "url" of the device page (including the baseurl) and its tags as an array.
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
            data = SafeYAML.load(header).reject { |key, _| key == "links" || key.start_with?("spec-") }
            data.merge("url" => "#{site.baseurl}#{device.url}", "tags" => device.data["tags"])
        end
    end
end
