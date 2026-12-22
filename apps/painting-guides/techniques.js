// Created by Claude (claude-opus-5-5)
// Date: 2026-12-20
//
// The painting techniques a step can name in its `techniques` list, by id. The viewer shows `label` as a chip with
// `about` as its tooltip; tools/build-sets.mjs rejects ids missing from here.

export const TECHNIQUES = {
  // Basics
  "priming": { label: "Priming", about: "An undercoat that gives paint a surface to grip" },
  "base-coat": { label: "Base Coat", about: "The first solid colour on an area, built up in thin, even coats" },
  "shading": { label: "Shading", about: "A thin dark wash that settles into the recesses" },
  "layering": { label: "Layering", about: "Lighter coats over smaller and smaller areas, leaving the darker paint in the recesses" },
  "highlighting": { label: "Highlighting", about: "Lighter paint on the edges and raised parts that catch the light" },
  "dry-brushing": { label: "Dry Brushing", about: "An almost dry brush dragged over texture so only the raised parts pick up paint" },
  "lining": { label: "Lining", about: "Paint placed by hand along a recess, seam or edge" },
  // Paint handling
  "mixing": { label: "Mixing Paints", about: "Two or more paints combined on the palette before painting" },
  "thinning": { label: "Thinning", about: "Paint let down with water or medium so it flows and keeps detail" },
  // Blending
  "glazing": { label: "Glazing", about: "Very thin, see-through coats that gradually shift the colour underneath" },
  "wet-blending": { label: "Wet Blending", about: "Two colours blended on the model while both are still wet" },
  "feathering": { label: "Feathering", about: "The edge of a fresh layer pulled out thin so it fades into the colour below" },
  "stippling": { label: "Stippling", about: "Many tiny dots that build up texture or a gradient" },
  "zenithal": { label: "Zenithal Priming", about: "Light primer from above over a dark one, so shadows and highlights are set before painting" },
  // Effects
  "sponge-chipping": { label: "Sponge Chipping", about: "Paint dabbed on with a torn sponge to look like chipped paint" },
  "weathering": { label: "Weathering", about: "Mud, rust, scratches and other signs of wear" },
  "osl": { label: "Object Source Lighting", about: "Painted light that appears to glow from something on the model" },
  "nmm": { label: "Non-Metallic Metal", about: "Metal painted with ordinary colours, using contrast to fake the shine" }
};
