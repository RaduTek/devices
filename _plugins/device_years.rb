# Groups devices by the year in their "release-date", which can be a year, a year and month, or a full date.
module DeviceYears
    UNKNOWN = "Unknown"

    module Filters
        # {{ site.devices | group_by_release_year: "newest" }} -> list of { name, items }
        # The years, and the devices in each, are sorted by release date: oldest first, unless the order
        # is "newest". Devices without a release date are always last, sorted by title.
        def group_by_release_year(devices, order = "oldest")
            by_title = devices.sort_by { |device| device["title"].to_s.downcase }
            dated, undated = by_title.partition { |device| DeviceYears.year(device) }

            years = dated.group_by { |device| DeviceYears.year(device) }.sort
            years.reverse! if order == "newest"
            groups = years.map do |year, items|
                { "name" => year, "items" => DeviceYears.sort_by_date(items, order) }
            end

            groups << { "name" => UNKNOWN, "items" => undated } unless undated.empty?
            groups
        end
    end

    def self.year(device)
        device["release-date"].to_s[/\A\d{4}/]
    end

    # Devices released on the same date keep their order
    def self.sort_by_date(devices, order)
        dates = devices.group_by { |device| device["release-date"].to_s }.sort
        dates.reverse! if order == "newest"
        dates.flat_map(&:last)
    end
end

Liquid::Template.register_filter(DeviceYears::Filters)
