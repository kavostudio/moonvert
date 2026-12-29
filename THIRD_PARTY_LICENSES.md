# Third-Party Licenses

Moonvert uses the following open-source libraries to power its conversion capabilities. We gratefully acknowledge the work of these projects and their contributors.

---

## FFmpeg

**Used for:** Audio and video conversion

**License:** GPL v2+ (built with libx264)

**Website:** https://ffmpeg.org

**Source Code:** [FFmpeg and codec sources](scripts/native-sources.lock) · [Build script](scripts/build-ffmpeg-darwin.sh)

FFmpeg is a complete, cross-platform solution to record, convert and stream audio and video.

```
FFmpeg is free software; you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation; either version 2 of the License, or
(at your option) any later version.

FFmpeg is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.
```

---

## ImageMagick

**Used for:** Image conversion and processing

**License:** ImageMagick License (Apache 2.0 derivative)

**Website:** https://imagemagick.org

**Source Code:** https://github.com/ImageMagick/ImageMagick

ImageMagick is a free, open-source software suite for displaying, converting, and editing raster image and vector image files.

```
Copyright @ 1999 ImageMagick Studio LLC, a non-profit organization
dedicated to making software imaging solutions freely available.

Licensed under the ImageMagick License (the "License"); you may not use
this file except in compliance with the License. You may obtain a copy
of the License at

    https://imagemagick.org/script/license.php

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

---

## GeoPandas

**Used for:** Geospatial file conversion

**License:** BSD 3-Clause License

**Website:** https://geopandas.org

**Source Code:** https://github.com/geopandas/geopandas

GeoPandas is an open source project to make working with geospatial data in Python easier.

```
Copyright (c) 2013-2022, GeoPandas developers.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of GeoPandas nor the names of its contributors may be used
  to endorse or promote products derived from this software without specific
  prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

---

## office2pdf

**Used for:** DOCX, PPTX and XLSX to PDF

**License:** [Apache 2.0](licenses/office2pdf.txt)

**Source Code:** https://github.com/developer0hye/office2pdf/tree/v0.12.1

---

## Pandoc

**Used for:** Document format conversion

**License:** GPL v2+

**Website:** https://pandoc.org

**Source Code:** https://github.com/jgm/pandoc

Pandoc is a universal document converter, capable of converting between numerous markup and document formats.

```
Copyright (C) 2006-2024 John MacFarlane

This program is free software; you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation; either version 2 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program; if not, write to the Free Software
Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA.
```

---

## Additional Dependencies

Moonvert also uses `@imagemagick/magick-wasm` for in-browser image processing, which is licensed under the Apache License 2.0.

For a complete list of JavaScript/TypeScript dependencies, see `package.json`.

---

_This file is part of Moonvert, licensed under AGPL-3.0. See [LICENSE](LICENSE) for details._
