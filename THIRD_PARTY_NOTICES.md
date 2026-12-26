# Third-party notices

DocEnv uses the open source projects below. Each one keeps its own copyright and license. These projects do not sponsor or endorse DocEnv.

This list covers the main libraries and the fonts. The packages they depend on have their own licenses, which are included when you install them. Review the complete list before distributing a packaged build.

## Excalidraw

The drawing editor and drawing previews use [Excalidraw](https://github.com/excalidraw/excalidraw).

Copyright (c) 2020 Excalidraw. [MIT License](#mit-license).

## Main libraries

| Project | Copyright | License |
| --- | --- | --- |
| [Mermaid](https://github.com/mermaid-js/mermaid) | Copyright (c) 2014 - 2022 Knut Sveidqvist | MIT |
| [Tiptap](https://github.com/ueberdosis/tiptap) | Copyright (c) 2025, Tiptap GmbH | MIT |
| [y-tiptap](https://github.com/ueberdosis/y-tiptap) | Copyright (c) 2019 Kevin Jahns, Copyright (c) 2025 Tiptap GmbH | MIT |
| [Yjs](https://github.com/yjs/yjs) | Copyright (c) 2023 Kevin Jahns and contributors | MIT |
| [lib0](https://github.com/dmonad/lib0) and [y-protocols](https://github.com/yjs/y-protocols) | Copyright (c) 2019 Kevin Jahns | MIT |
| [React](https://github.com/facebook/react) | Copyright (c) Meta Platforms, Inc. and affiliates | MIT |
| [Better Auth](https://github.com/better-auth/better-auth) | Copyright (c) 2024 - present, Bereket Engida | MIT |
| [Fastify](https://github.com/fastify/fastify) | Copyright (c) 2016-present The Fastify team | MIT |
| [node-postgres](https://github.com/brianc/node-postgres) | Copyright (c) 2010 - 2021 Brian Carlson | MIT |
| [Zod](https://github.com/colinhacks/zod) | Copyright (c) 2025 Colin McDonnell | MIT |
| [sharp](https://github.com/lovell/sharp) | Lovell Fuller and contributors | Apache-2.0 |

## Libraries with other licenses

| Project | Where DocEnv uses it | License |
| --- | --- | --- |
| [ELK for JavaScript](https://github.com/kieler/elkjs) | Diagram layout in the web app | EPL-2.0 or GPL-3.0-or-later |
| [DOMPurify](https://github.com/cure53/DOMPurify) | Cleaning diagram output in the web app | MPL-2.0 or Apache-2.0 |
| [pako](https://github.com/nodeca/pako) | Compression in the web app | MIT and Zlib |
| [libvips](https://github.com/lovell/sharp-libvips) and the libraries it includes | Image processing in the API | LGPL-3.0-or-later and others |

## Command line tool

| Project | Copyright | License |
| --- | --- | --- |
| [Cobra](https://github.com/spf13/cobra) | The Cobra authors | Apache-2.0 |
| [pflag](https://github.com/spf13/pflag) | Copyright (c) 2012 Alex Ogier, Copyright (c) 2012 The Go Authors | BSD-3-Clause |
| [goldmark](https://github.com/yuin/goldmark) | Copyright (c) 2019 Yusuke Inuzuka | MIT |
| [go-keyring](https://github.com/zalando/go-keyring) | Copyright (c) 2016 Zalando SE | MIT |
| [MCP Go SDK](https://github.com/modelcontextprotocol/go-sdk) | The MCP Go SDK authors | [Apache-2.0 and MIT](https://github.com/modelcontextprotocol/go-sdk/blob/main/LICENSE) |

[go.mod](apps/cli/go.mod) lists every module, including the Go project’s own libraries.

## Fonts copied from Excalidraw

The web app build copies these fonts from the Excalidraw package.

| Font | Copyright | License |
| --- | --- | --- |
| Excalifont | Copyright (c) 2024 Excalidraw | [OFL-1.1](#sil-open-font-license-11) |
| Virgil | Copyright (c) 2011 Your Own Font Foundry | OFL-1.1 |
| Assistant | Copyright 2020 The Assistant Project Authors, Copyright 2010 The Source Sans Pro Authors, with Reserved Font Name "Source" | OFL-1.1 |
| Cascadia Code | (c) 2020 Microsoft Corporation | OFL-1.1 |
| Lilita One | Copyright (c) 2011 Juan Montoreano, with Reserved Font Names "Lilita One" | OFL-1.1 |
| Nunito | Copyright 2014 The Nunito Project Authors | OFL-1.1 |
| Xiaolai | Copyright (c) 2020 LXGW | OFL-1.1 |
| Comic Shanns | Copyright (c) 2018 Shannon Miwa, 2023 Jesus Gonzalez, 2023 Rodrigo Batista de Moraes, 2024 Fini Jastrow, 2024 Kyle Beechly | [MIT](#mit-license) |
| Liberation Sans 1.05 | Digitized data (c) 2007 Ascender Corporation | [GPL-2.0 with font exceptions](https://github.com/liberationfonts/liberation-1.7-fonts/blob/master/License.txt) |

## Website fonts

Inter, Space Grotesk and IBM Plex Mono use OFL-1.1. Their license files are in [apps/site/public/fonts](apps/site/public/fonts).

## License texts

### MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### SIL Open Font License 1.1

```text
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```
