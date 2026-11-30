# Renderer upstream

The Gaussian texture/instanced-quad projection and worker counting-sort
architecture in `../renderer.js` is adapted from Kevin Kwok's MIT renderer:

https://github.com/antimatter15/splat/blob/ba182b51b7c2ad5738cdd6741cd63336d27470fb/main.js

Copyright (c) 2023 Kevin Kwok. See `antimatter15-LICENSE.txt`.

The adaptation receives native full-precision covariance and spectra, renders
three independent HDR wavelength images, and applies one coupled image-level
asinh display transform. It does not use upstream's photographic RGBA format,
remote assets, camera fade, covariance packing multiplier, or fixed-size cap.
Depth ordering uses two stable 16-bit counting passes on Float32 depth keys,
rather than quantizing all depths into 16 bits. Native per-group support radius,
alpha cutoff and covariance floor are passed through scene metadata.

No upstream code or resources are downloaded at runtime.
