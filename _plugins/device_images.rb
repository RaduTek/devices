require "digest"
require "fileutils"
require "open3"

# Resizes the images of the devices, so that pages don't have to load the originals. Adds to each device:
#   thumbnail_url   small version of its "image", for the lists and Cover Flow
#   photos          images for the device page, as a list of { small, medium, full } URLs: the ones
#                   in "gallery" or, without it, only "image"
# The URLs don't include the baseurl.
#
# The resized files are published in /thumbs/ and cached in .jekyll-cache/thumbs/. Images that are already
# small enough are used as they are. Needs ImageMagick, without it the originals are used everywhere.
module DeviceImages
    SIZES = { "small" => 300, "medium" => 640 } # longest side, in pixels
    QUALITY = 85
    RESIZABLE = /\.(jpe?g|png|webp)\z/i

    class Generator < Jekyll::Generator
        safe true
        priority :high # before devices.json

        def generate(site)
            @site = site
            @images = {}
            site.collections["devices"].docs.each do |device|
                gallery = Array(device.data["gallery"])
                image = device.data["image"] || gallery.first
                gallery = [image].compact if gallery.empty?

                device.data["thumbnail_url"] = versions(device, image)["small"] if image
                device.data["photos"] = gallery.map { |path| versions(device, path) }
            end
        end

        private

        # Several devices can use the same image
        def versions(device, image)
            path = File.expand_path(image, File.dirname(device.path))
            @images[path] ||= create_versions(device, path, File.expand_path("../#{image}", device.url))
        end

        def create_versions(device, path, url)
            urls = { "full" => url, "small" => url, "medium" => url }
            unless File.file?(path)
                Jekyll.logger.warn "Device images:", "#{device.relative_path}: #{path} does not exist"
                return urls
            end
            return urls unless path.match?(RESIZABLE) && command

            digest = Digest::SHA256.file(path).hexdigest[0, 16]
            longest = longest_side(path, digest)
            SIZES.each do |name, size|
                urls[name] = resize(path, digest, url, name, size) || url if longest > size
            end
            urls
        end

        def resize(path, digest, url, name, size)
            base = @site.in_source_dir(@site.cache_dir, "thumbs", "#{digest}-#{size}-#{QUALITY}")
            dir = "/thumbs/#{name}#{File.dirname(url)}"
            target = File.join(base, dir, File.basename(url))
            unless File.file?(target)
                FileUtils.mkdir_p(File.dirname(target))
                return unless run(*command, path, "-auto-orient", "-thumbnail", "#{size}x#{size}>",
                    "-quality", QUALITY.to_s, target)
            end
            @site.static_files << Jekyll::StaticFile.new(@site, base, dir, File.basename(url))
            "#{dir}/#{File.basename(url)}"
        end

        def longest_side(path, digest)
            @sizes ||= Jekyll::Cache.new("DeviceImages")
            @sizes.getset(digest) do
                output = run(*command, "#{path}[0]", "-format", "%w %h", "info:")
                output ? output.split.map(&:to_i).max : 0
            end
        end

        # Version 7 of ImageMagick has "magick", older ones only "convert"
        def command
            return @command if defined?(@command)
            @command = [["magick"], ["convert"]].find do |name|
                Open3.capture2e(*name, "-version").first.include?("ImageMagick")
            rescue Errno::ENOENT
                false
            end
            Jekyll.logger.warn "Device images:", "ImageMagick not found, the images are not resized" unless @command
            @command
        end

        # Output of the command, nil if it failed
        def run(*arguments)
            output, errors, status = Open3.capture3(*arguments)
            return output if status.success?
            Jekyll.logger.warn "Device images:", errors.strip
            nil
        end
    end
end
