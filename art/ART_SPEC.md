# Art specification

## Scale and view

- One cell is one world unit and 16 logical pixels; textures use 16 texels per unit.
- Logical picture 640 × 360, shown at whole multiples; fixed orthographic camera pitched 8°.
- Human figures stand about 32 px (two cells); the collision box is 10 × 23 and never comes from art.
- Play plane z = 0. Interiors reach z = −3; decoration never shares the two pixel walking lip.

## Palette

| Function         | Dark    | Middle  | Light   |
| ---------------- | ------- | ------- | ------- |
| Open water       | #101C30 | #214365 | #518399 |
| Submerged steel  | #17212B | #394A55 | #73808A |
| Paint and rust   | #522E32 | #A9523C | #DA8760 |
| Galley warmth    | #78462C | #D68C40 | #FFD88D |
| Living things    | #203D3B | #4F8360 | #A6C680 |
| Notes and canvas | #6A655E | #B9B5A1 | #F4EBD0 |
| Signal accents   | #C44757 | #F7BF4E | #73E0D4 |

Signal hues mean active information and come with shape, place and words.

## Textures and replacing them

Every texture is painted by a function in `src/view/textures/paint.ts` (name, size, normal
strength). To replace one with hand art:

1. Put a PNG of the same size in `public/assets/textures/`.
2. List it in `public/assets/textures/manifest.json`:
   `{ "textures": { "crate": "assets/textures/crate.png" } }`
3. Reload. A missing or broken file is reported on screen and the painted version is used.

## Models and animation

Models are assembled in code in `src/view/models/` from boxes, cylinders and tubes. The figure
(`watchkeeper.ts`) steps poses at pixel-art rates: idle 4 frames at 4 fps, walk 8 at 10 fps, climb
6 tied to distance, land 3, reach 4. The five residents reuse it with their own colours, an
accessory and a keepsake, plus sit, eat, work, talk, fiddle, cough and sleep poses. Bean
(`models/cat.ts`) walks, sits and curls up.

The sea is drawn by `src/view/dive/`: chunk meshes textured from the `rockAtlas` sheet (fourteen
64 px tiles, one per rock in id order), props, the diver and field scenery.

Machines, pipes, cables, loose water, haze and build marks are drawn by
`src/view/scene/machines.ts` from the station state. Item icons are 16 × 16 pixel shapes in
`src/content/icons.ts`, recoloured per item.
