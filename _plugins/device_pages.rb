# Generates listing pages for the devices collection:
#   /Apple/         one per manufacturer, using the "manufacturer" layout
#   /types/laptop/  one per tag in _data/device_tags.yml that is in use, using the "device-type" layout
#
# The device types in use are also available to templates as site.data.device_types
# (key, label, comment, count, url).
module DevicePages
    def self.manufacturer_dir(name)
        Jekyll::Utils.slugify(name.to_s, mode: "pretty", cased: true)
    end

    class Generator < Jekyll::Generator
        safe true

        def generate(site)
            devices = site.collections["devices"].docs

            names = devices.map { |device| device.data["manufacturer"].to_s }
            names.uniq.reject(&:empty?).each do |name|
                add_page(site, DevicePages.manufacturer_dir(name),
                    "layout" => "manufacturer", "title" => name, "manufacturer" => name)
            end

            types = device_types(site, devices)
            site.data["device_types"] = types
            types.each do |type|
                add_page(site, type["url"],
                    "layout" => "device-type", "title" => type["label"], "device_type" => type)
            end
        end

        private

        def device_types(site, devices)
            counts = devices.flat_map { |device| Array(device.data["tags"]).uniq }.tally
            types = site.data["device_tags"].select { |tag| counts.key?(tag["key"]) }
            types = types.map do |tag|
                tag.merge("count" => counts[tag["key"]], "url" => "/types/#{tag["key"]}/")
            end
            types.sort_by { |type| type["label"].downcase }
        end

        def add_page(site, dir, data)
            page = Jekyll::PageWithoutAFile.new(site, site.source, dir, "index.html")
            page.data.merge!(data)
            site.pages << page
        end
    end

    module Filters
        # {{ "Apple" | manufacturer_url }} -> /Apple/ (including the baseurl)
        def manufacturer_url(name)
            relative_url("/#{DevicePages.manufacturer_dir(name)}/")
        end
    end
end

Liquid::Template.register_filter(DevicePages::Filters)
