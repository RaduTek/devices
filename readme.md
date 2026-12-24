# RaduTek's Devices

This is a simple Jekyll website that documents my collection of devices.

It is designed to be viewed on any web browser capable of minimal CSS and HTML.


## Device images

The images of a device are set in its front matter, with paths relative to its file:

```yaml
image: images/N97.jpg
gallery:
    - images/N97.jpg
    - images/N97-open.jpg
```

- `image` is shown in the lists and in Cover Flow.
- `gallery` (optional) has the images shown on the device page, the first one being the large one. Include `image` in it if it should also appear there. Without `gallery`, the page shows only `image`.

Add the images in full size: smaller versions are generated during the build, which needs [ImageMagick](https://imagemagick.org). Without it, the site still works, but loads the original images everywhere.
