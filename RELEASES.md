# Release record

## Taylor Panel Lab link compatibility

[Open Taylor Panel Lab](https://weserfishley1985.github.io/Taylor-Panel-Lab/) · [Current source](https://github.com/weserfishley1985/Taylor-Panel-Lab)

This repository keeps existing links working. The planner, shared project and Woodcrafters entry pages forward to the matching Taylor Panel Lab pages. Preserve these pages, their GitHub Pages deployment, all existing project files and the direct PDF download. Keep link fragments out of public files. The build here writes a local preview. Use the current source for new releases.

The last complete deployment in this repository was `21f82f1cb47ea09ffa00239910078df27cafd7ec`. To recover the previous standalone pages, restore the three entry files from this revision. The earlier landing page still points here. Queries and fragments stay intact when the browser follows a project link.

## Taylor Panel Lab

R1 presentation change requested by the owner. The new name appears on the planner, shared project pages, new reports, cut sheets, exported plans and default download names. The logo, slogan, project format, calculations and published URLs stay the same. The public Woodcrafters viewer retains its embedded model and previously published PDF. Older downloaded files keep their existing text.

Local checks passed on desktop and phone layouts, including a shared project, the public viewer, the planner download, CSV, SVG and a 14-page PDF with an editable model. All 43 automated checks passed against the packaged modules, including earlier report recognition and wall cut sheets. Rebuilding the shared viewer reproduced the tested page. Restore the previous branding by reverting this change to the files at `29fe11a2b9e6`.

## Measured openings, curved walls and 3D drawing networks

R3 geometry and takeoff release. Select native files with **Build from plans**. The reader runs in the browser. Projects remain v16. No change to saved shared models, map providers, rates, or files required for older links.

- DWG now recovers validated solid and region loops with through-openings, circular bores and elliptical edges. Tilted closed lightweight polylines, closed hatch boundaries and selected uncreased subdivision meshes can supply roof surfaces. Multilines supply their reference axis. Matching 3D line elevations can establish individual roof slopes without a common pitch label. At line joins, elevations must agree within 0.001 ft. A pitch conflict or an unverified surface requires review.
- Revit now resolves supported solid differences, unions, intersections, hollow profiles and coplanar overlaps. It can use profiled, mapped and closed mesh wall data, wall cutouts and measured opening height. A circular wall band with concentric sides uses chords within ⅛ inch of the centerline. Confirm all arc cuts, slopes, openings and panel breaks on the original model. The preview remains an exterior planner, with other trades shown as reference geometry.
- The planner splits a surface around a measured opening. Opening edges become flashing and internal partition lines stay unlabeled. Plane counts may therefore exceed physical slope counts. Net area excludes the hole. Verify blank lengths, panel continuity and trim against shop details. Curved edges and smooth surfaces are sampled estimates.
- Boundaries still requiring review or manual work include arbitrary freeform solids, creased meshes, partial-depth cuts, inconsistent levels, conflicting or unclosed contours, unidentified objects and external underlays. No file is fetched from paths embedded in the drawings. A missing measurement cannot be established from a record box alone. Existing file and model size limits still apply.
- Local verification covered 40 suites. Fresh binary DWGs included straight and round cutouts, hatches, splines, tilted surfaces, smoothed mesh facets, invalid topology and an asymmetric roof with measured pitches 6/12 and 3.6/12. A 4 × 4 ft opening reduced 1,785 sq ft to 1,769 sq ft, with four flashing edges and 1,977.8 sq ft sloped. A separate 48 × 32 ft hatch with the same opening retained 1,520 sq ft. Browser checks included mobile and keyboard use, CSV and SVG, Undo, Save and Open. Revit 2025 house, 2024 office and the linked architectural and mechanical set were checked with native files. New Revit solid operations, profiled walls and curved placement were tested with generated decoder records, including a rotated, mirrored linked wall with a roof cutout. This does not establish compatibility with every authoring version or fabrication workflow.
- Deploy both entry points and the reader modules together. Check measured net area, pitch, opening count and incomplete-input handling on Pages. Roll back by reverting this release to parent 5087f43f4643e5a9f36c762d7119a295fdc78799.

## Revit link alignment and measured solid geometry

R3 import and calculation release. Use **Build from plans** and select the main file and its references together. The existing file limits apply. Files stay in the browser. Both planner entry points use the same reader. Saved projects remain v16. No project files are included in this release.

- The planner reads supported Revit link instance positions, elevations, rotations and reflections, composes direct placements down link chains and distinguishes repeated instances. Automatic placement uses the saved position of a matching local file. The link name alone cannot establish whether the selected file is the correct revision. Check the model against the original drawings.
- For missing position data, unique matching room or column locations, a matching asymmetric slab, or level and air terminal evidence can suggest a fit. These estimates require review. Missing, unsupported, ambiguous, disabled or circular links are reported. Tilt, shear, unrecognized record layouts, mixed floor datums and cloud-only references are not resolved automatically. Select the right local files, inspect the teal overlay and use **Update link preview** or **Restore automatic alignment**. Limit of 32 placements including the main model.
- Revit geometry now includes measured rotated wall profiles and selected sloped extrusions, swept gables, mapped and compound roof elements, indexed outlines and arcs. Curved outlines use straight segments and require review. Floor, ceiling, glazing, room, fixture, equipment and service geometry appears as reference linework. This linework is excluded from metal quantities. Only supported exterior measurements contribute to an editable building. Verify all omissions, openings and material assignments before ordering.
- DWG support adds planar, straight-edged ACIS bodies and regions with validated topology, tilted flat panels and their transformed inserts. Curved or hollow bodies, unsupported solid operations, incomplete proxies and ambiguous roof surfaces can still require manual measurements. A bounding box is insufficient evidence for a measured roof.
- Verification covered 36 passing suites. A real 2025 architectural and mechanical set confirmed saved origin alignment, missing and circular link warnings, 25 ducts, 6 pipes, 35 fittings and 7 terminals. It contained no decoded roof. A controlled copy supplied a 90° turn and offsets of 12.5, −7.25 and 3 ft. A separate controlled link using an existing gable file verified automatic building creation. Generated records tested reflection, repeats, nested placement, corrupt data, sweeps, compound and curved profiles. Real-file placement testing covers the observed 2025 layout only.
- Browser checks included a 2025 gable and 2024 office, linked and six-plane DWGs, generated SAT and SAB bodies, omitted geometry, manual adjustment and reset, desktop and narrow previews, shared-project entry, PDF, DXF, ZIP, Undo, Save → Open, CSV and SVG. Deploy both entry points and reader modules together. Check the live model counts and placement fields after Pages updates.
- Roll back by reverting this release to parent 93dfee2bb705f1b0a4e7ef8c60c03f8390c979ca.

## Local linked models and complex roof geometry

R3 import and calculation release. In **Build from plans**, select the host and linked files together or choose a ZIP. Files stay in the browser. Only the selected files are considered. No links to a computer, network folder, cloud service or address in a drawing are opened. The bundled readers load from the planner site. v16 saved projects and existing shared project files are unchanged.

- Select up to 8 native files totaling at most 256 MiB. DWG remains limited to 32 MiB each and RVT to 192 MiB each. Existing archive expansion limits remain 64 MiB. Compare all takeoffs with the original models before ordering.
- DWG model space supports nested local external drawings, repeated inserts, transformations and overlays. Reference matching prefers a relative archive path, then a unique basename. The preview includes sampled curves, bulged polylines, ellipses, splines and meshes. Curve samples are for review. Proxy objects, arbitrary solids, unmatched layers and ambiguous references may be omitted. Supported roof meshes use measured elevations, drawing Z = 0 as the base, coplanar triangle merging and shared edge splitting. For 2D drawings, connected named wall, roof, hip, ridge and valley linework plus consistent pitch and height evidence can establish a nonrectangular, common-pitch exterior. Unresolved geometry goes to review.
- Revit reads local TransmissionData link names and load states, resolves matching models, skips duplicates and reports missing, ambiguous, disabled and circular links. A DWG link can contribute measured 3D roof faces. The link table does not verify each instance placement. Review the origin-aligned preview, apply any offsets or rotation, then build. Repeated instances, arbitrary placements, separate floor datums, unsupported families and remote links are not automatically reconstructed. Unmatched models require explicit inclusion. Revit roof extraction includes measured planar facets, grouped slabs and verified openings. Check flashing, panel runs, cutouts and junctions on split planes. Overlapping footprints or surfaces cannot be accepted as one automatic takeoff.
- Verification included 32 passing suites with binary DWGs, Revit metadata, mesh and opening fixtures, two connected model fragments, placement, duplicate and overlap checks. Local browser runs covered a six-plane L-shaped DWG, linked drawings and missing references, adding a missing roof file, a linked 3D DWG ZIP, Revit 2024 and 2025 projects, a real architectural/mechanical reference set with no recoverable roof, and a separate two-model placement exercise with three roof planes and 24 exterior openings. Checked narrow and desktop layouts, keyboard selection, Undo, Save → Open, CSV and SVG. PDF, DXF, ZIP and malformed inputs were rechecked. No source drawings or saved test models are included.
- Deploy both entry points and native assets together. Verify the linked selector, geometry and reference warnings on Pages. Roll back by reverting this release to parent defa5cf14c9a03c21b7da30cab1646bc7f2cd70a.

## Native AutoCAD drawings and Revit projects

R3 import and geometry change. Use **Build from plans** in the hosted planner to select local DWG or RVT files. The browser loads the applicable reader from share/native and runs it in a temporary worker. No file upload, model conversion service, embedded script execution or retrieval of external references is needed. For library sources and license files see share/native/NOTICE.txt. Keep the reader assets with the hosted app. The standalone offline HTML requires the hosted planner for native import.

- DWG up to 32 MiB. Reads supported visible model-space lines, straight polylines, blocks, text, units and layers. The layered measurement and text readers build an editable draft when dimensions, shape, height and pitch are supported. Review unitless files, curves, proxies, external references and solids. Paper space and arbitrary 3D solids are outside the automatic path. Bind references before importing.
- One local RVT up to 192 MiB. Focused on Revit 2023–2025. Other releases are experimental and may fail. Reads resolved wall centerlines, planar roof skins and hosted exterior openings in project coordinates, in feet. Preserves measured pitch, low edge elevation and roof direction. A single connected exterior is required for a direct build. Review projects with multiple buildings, setbacks, voids, links, curved surfaces or unmatched elements. Omitted and estimated elements can affect quantities. Check wall offsets, rough opening sizes, materials, finishes and the entire takeoff against the source before ordering.
- ZIP, gzip and zlib limits remain 64 MiB. Native drawings must be complete and unencrypted. The app can show supported linework and ask for measurements when a complete model cannot be established. Errors and cancellation leave the active project in place. Saved project format v16 and existing shared project files are unchanged.
- Verification before publication included 28 automated suites, seven DWG version signatures with binary fixtures, offset walls, openings, roof geometry, review and corruption checks. Browser runs built a layered DWG, a 2025 Revit gable with two planes, four walls and 13 exterior openings, and a 2024 Revit office with an L-shaped roof, six walls and 11 exterior openings. Checked Undo, Save → Open, CSV and SVG for all three. A detail drawing and a Revit file without a roof went to review. PDF, DXF, ZIP, keyboard and narrow-screen DWG checks passed. Test drawings are excluded from this repository.
- Publish both planner entry points and the readers together on GitHub Pages. Confirm the live selector and new builds after deployment. Roll back by reverting this release to parent 433558e2cdfdd7caff892e6b74ba04e49dcf7f94.

## Local plan sets, CAD and scanned labels

R3 calculation and import change. Use **Build from PDF or plans** for the drawings of one building. The app reads the original sheets and creates an editable exterior when it can validate the measurements. It uses the existing network, industrial, scaled elevation and scan readers first. English printed-label recognition runs locally in the hosted app for drawings that need it. The model and takeoff remain estimates. Check the drawing references, all exterior surfaces, dimensions and opening locations before ordering.

- Select one or more PDF, ASCII DXF, TIFF, PNG, JPEG, WebP, BMP, GIF or AVIF files. GIF uses the first frame. Image formats require browser decoding. Sheets are ordered numerically by file name, then by page. The drawing preview identifies the source of each sheet.
- ZIP supports Store and Deflate. A single drawing can also be gzip or zlib compressed. Limits are 32 files, 64 MiB in total before and after unpacking, and 250 pages. Unpack nested archives and RAR or 7z first. Export a standard ZIP for ZIP64, multi-volume or password-protected sources. Saved JSON sidecars in ZIPs are ignored. Open saved projects separately.
- Classic strip TIFF supports uncompressed, CCITT RLE / Group 3 / Group 4, LZW, PackBits and Deflate. Limits are 32 pages, 40 MP each, 200 MP total and 16,384 pixels on either side. Export tiled, BigTIFF or JPEG-in-TIFF drawings to PDF or PNG.
- DXF supports visible model-space text, straight lines, straight polylines and supported blocks up to 32 MiB. Automatic geometry needs recognizable exterior layers and drawing units or sufficient explicit dimensions. Curves, paper-space views, external references and arbitrary solids can require a flattened dimensioned PDF. Export native DWG, Revit and IFC drawings to PDF or ASCII DXF.
- Added feet, inches, metric labels, explicit drawing units, plotted metric scales, degrees, percent slopes and roof direction aliases. A bare number does not establish units. Pixel width alone does not establish scale. Missing evidence and conflicts go to review. The scan search is bounded to the first 16 sheets and local OCR to 16 eligible pages within 90 seconds. Handwriting, poor scans, mixed layouts and unusual abbreviations can still need manual review. Unsupported labels and roof details may be omitted.
- Hosted English OCR loads the worker, WebAssembly and trained data from share/ocr on demand. No plans go to an OCR service. See share/ocr/NOTICE.txt and LICENSE. Unavailable assets leave the sheet preview and measurement tools in place. Existing project schema, saved report entry point and shared project assets are preserved.

Verification included 25 Node suites, browser builds from four original plan sets, a new metric sheet, a layered CAD drawing, 15 alternate representations of one dimensioned building, ambiguous and missing dimensions, narrow and desktop layouts, Undo and a multi-plane Save → Open check with CSV and SVG exports. The local test projects and original plans are excluded. Roll back this change by reverting the release commit. Parent b5f1f43cbd291f641c6b30c6472242bda454534c.

## Canopy and south projection dimensions

Build from PDF now matches the office canopy to dimension chains on the first and second reflected ceiling plans, including separate plan scales on sheets with enlarged details. The lower deck locations, lengths and projections are taken from closed, matching strings. The upper L reports outside runs including the corner. Drawing references list sheet numbers, underside heights, pitch and remaining estimates.

The stepped south roof uses the width and both offsets from its own roof dimension chain. A numeric depth needs an aligned dimension line. A manufacturer reference, conflict or missing measurement keeps the estimated depth flagged. To apply a later confirmation, open Drawing references and enter the supplier depth. The exterior edge and low eave move together to keep the ridge fixed. Undo restores prior geometry. The original PDF and project are not part of this release.

Verified in 14 local test suites plus a 25-sheet PDF. Tests include a different building, a detached dimension label, revisions to chain lengths, conflicting depths, missing labels, manual confirmation and preservation of the ridge. Fascia heights and upper drainage still require framing or supplier details.

## Build warehouse and office projects from dimensioned PDFs

R3. Build from PDF now correlates first-floor and roof dimensions, material keys, ridge marks and elevation heights for an orthogonal warehouse with an attached east office wing. Matching plans include scheduled exterior doors, elevation glazing, hatched wood bands and recognized canopy and parapet sections. Metal coverage defaults to 18-inch MS200, 16-inch Board and Batten and 12-inch SmoothWall with 1.5-inch depth. Change these in Roof & wall materials. Size and location estimates still need field checks. Drain details no longer provide a main roof pitch. Format 16 accepts optional per-edge wall labels and still reads earlier projects. No model lookup, source uploads or external analysis service was added.

**PASS.** Fourteen local JS suites including synthetic geometry, door removal and height changes, inconsistent slope rejection, mixed materials, save/open and portable export. Tested a 25-sheet vector PDF through PDF.js with all positions, cut lengths and counts compared after construction. **NOT VERIFIED** at commit time in a hosted browser or in the field. Existing residential and scanned-plan routes remain available. Other orientations, unmatched conventions and undimensioned or obscured details may require review. Long runs remain unsplit.

**Rollback.** Restore the changed source, test, report record and both generated viewers from c76c8db43e6e33e4e69eb669aca40bdffb4c8b9b. Public project snapshots and earlier links are unchanged.

## Separate roof coverings and wall profiles

R3 calculation change. Use **Roof & wall materials** in Live Takeoff to specify membrane and deck surfaces, reference walls or an individual cladding profile, gauge, width, pan and finish. Non-panel surfaces remain visible in the model. Metal roof area and cuts exclude membrane and deck. Wall cuts and schedules use each wall's coverage. The optional price calculator still uses a common wall rate.

**Compatibility.** Format 16 reads editable files from versions 2 through 15. Use the updated planner for new files. Both the planner and shared viewer include these changes.

**PASS.** Thirteen automated suites, including mixed materials, cut and trim calculations and project round trips, plus local PDF fixture checks. **NOT VERIFIED** at commit time on the new hosted build or in the field.

**Rollback.** Restore all changed modules, report scripts, tests, release notes and both HTML viewers together from 0ab578ef2863de8b6ba7464fddfec57100660a14. Keep a copy of format 16 projects for the updated reader.

## Show fitted trim before pricing — December 21, 2026

R3 follow-up. Unpriced casing, fascia and other applied trim now show their fitted quantities immediately. An older quote that already charges for measured edges retains its prior basis. No project format change.

**PASS.** On the preceding hosted build, a blank project imported the original ten-sheet drawing from PDF, resolved all three remaining opening heights, fitted 11 ridge caps and 30 window casings and showed 307 stock pieces with a two-inch lap. Desktop and mobile-width calculator checks and a 118-page priced takeoff agreed on category totals, tax and total. The initial unpriced trim display issue found there now has regression coverage. All twelve V8 suites passed again. **NOT VERIFIED** at commit time on the new hosted build or in the field.

**Rollback.** Restore the report module, tests and both generated viewers from edf8d8087866d18b3b28e345a7628a1c65e1f9a2 to undo this display correction.

## Opening schedules and takeoff pricing — December 21, 2026

R3 calculation change. Format 15 now allows optional item rates on editable quotes. Previous quotes keep their roof and edge basis until a unit or price changes. Portable models omit prices. Use Project & quote → Price calculator or the shortcut in Live Takeoff. Rates are USD per square foot, linear foot or panel for ordered blanks. For trim use installed linear feet or calculated stock pieces with laps. Measured hips, valleys and flashing have length only. Select trim in Building trim for casing, fascia and stock counts. Blank rates are excluded. Totals add rounded line amounts, additional items and optional tax. Check excluded runs, field dimensions and supplier units before ordering.

The scan reader now follows faint schedule entries, distinguishes abbreviated transoms from door dimensions and requires a unique supported height with matching window peers or door evidence. Ambiguous cases stay flagged. A scheduled height does not establish the window sill.

**PASS in V8.** Twelve suites covering pricing and reports, quote round trips, schedule evidence, geometry, scanned exteriors and openings, trim placement, caps, casings and panel lists. The original scan resolved the three outstanding heights without an existing project. Both generated viewers include the new controls. **NOT VERIFIED** at commit time in the hosted browser, on physical touchscreens or in the field.

**Rollback.** Restore the sources and both generated viewers together from 312ea9e24376f023b2cfe649753511693b0add8b. Older builds ignore new item rates. Preserve an editable copy before reverting.

## Ridge caps and close window casings — December 21, 2026

R3 calculation change. Format 15 is unchanged. Independent edit handles on scanned roof steps and dormers stay separate. A lone ridge can use one unlabeled partner at exactly the same geographic endpoints. Both ends must agree in height within 1 mm. Both wings must lie on opposing faces sloping away from the joint. Existing connected pairs keep their original priority. Unmatched edges still need review.

Aligned rectangular windows less than two casing widths apart share the head and sill. A divider fits the clear gap, split into two equal faces if wider than the selected casing. For a small step of at most one casing width, separate heads and sills retain their elevations and the facing jambs can meet halfway when at least one casing width fits. The runs list fitted widths. Check field dimensions, stock availability and minimum practical widths with the fabricator. The geometry of roofs, walls and openings is unchanged.

**PASS in V8.** Geometry, roof trim, building trim, trim position, scanned exteriors, independent ridge and window fixtures. Compared calculated corner heights instead of function identities in the panel invariance test. Checked the two generated viewers for the same trim code. On dimensions from a fresh scan, 11 two-sided caps, 40 framed openings and 233 trim runs passed axis and lap arithmetic checks. **NOT VERIFIED** at commit time on the hosted build, physical touchscreens or in the field.

**Rollback.** Restore the changed source files and both generated pages together from b8c01d7ba1f1e6373077d6fbf9914b7750770331. That revision omits independent ridge caps and close casings.

## Trim positioning and visible joints — December 21, 2026

R3 · All five existing trim types. Trim pieces now use the selected stock length, optional overlap and offsets by enabled trim type. Both viewers place cross-joints on the actual trim surfaces. A temporary guide and drag strip show the selected run. Stock counts, run details, material reports and cut PDFs use the same layout. Format 15 accepts the additional fields and retains the original starts with zero lap for older projects. Quote rates still use measured edge length. Project geometry and panel offsets are unchanged.

**PASS in V8.** Trim geometry and controller simulation, 23-run workshop, sloping edges, jambs, both ridge wings, stock and overlap arithmetic, grouped movement, cancellation, resets, SVG redraw, project and portable PDF round trips, both generated pages, prior panels, measurement and aerial model suites. **PASS on GitHub Pages at 83530702fe5f.** Dragged all five trim types and checked Undo, matching-type movement, all-trim reset, the 390 px viewport, saving and reopening, and the downloaded cut PDF. For a 32 ft ridge on 120″ stock, a 12″ first seam with 2″ lap gave a 14″ starter, three full pieces and an 18″ end. The 23-run test had 60 pieces total. Saved faces, walls, openings and panel options matched the original. A follow-up separates the control hint from the drag strip and reserves room under the viewer. **NOT VERIFIED.** Physical touchscreen, field dimensions and fabrication rules. The graphical joint limit is 24,000 per model. Quantities remain available for longer runs with a display warning. Verify short cuts, lap direction and manufacturer limits.

**Rollback checkpoint.** Before trim positioning · b7fe2bc03e8a0d906737ec7936a0734aa52e3eb9 · format 15. Trim used a single stock length with no visible joints. Restore source and both generated pages together to roll back. Older readers ignore offsets and laps.

## Moving roof and wall panels — December 21, 2026

R3 · Panel grids, formed surfaces, cut sheets, reports and project persistence. In Move panels, a single drag shifts every roof run or every siding run. Opposing slopes retain their relative alignment. Wall shifts follow each wall’s own start. Offsets are optional signed inches in the roof and wall settings in project format 15. Missing values retain existing starts. Shared projects display the saved layout without the editing tools. Trim and building geometry are unchanged.

**PASS in V8.** Main and shared bundle syntax, simulated drag and cancellation, independent groups, fixed area, full stock on both partials, 16″ profiles, wall cutouts, CSV, wall sheets, project and portable model round trips, and existing geometry, pricing, panel and aerial model tests. A 40 ft gable with a 4″ shift uses 31 blanks per slope with 4″ and 12″ edges. **PASS on GitHub Pages at 0c897034da78.** Direct roof and wall drags, strip drag at desktop and 390 px width, nudge, reset, Undo and a fresh browser reopen. On an 11-plane, 12-wall project, shifts of +4″ roof and −3″ wall produced 288 roof and 224 wall blanks in the reopened takeoff and downloaded CSV. The downloaded 34-page cut PDF contained all 11 roof edge notes and 12 starter trim notes. Compared the saved geometry, openings and trim with the original. A follow-up CSS adjustment reduces the toolbar height in narrow viewports. **NOT VERIFIED.** Physical touchscreen behavior and field fit. Confirm narrow strips, laps and profile details before ordering.

**Rollback checkpoint.** Before panel positioning · 8fef99b06340b94a43e6332cd62e6c67ae903406 (format 15). Fixed panel starts. Restore all source and both generated pages from this revision to roll back. Earlier readers ignore optional offsets.

## Map selection and roof edges — December 21, 2026

Auto-outline checks competing US building footprints against independent survey edges. A refined outline must retain the selected click. An ambiguous gap between nearby roofs prompts another selection. The planner can retry a failed roof fit with small map rounding errors removed and compare gabled and hipped wings with height or optical data. Both map previews and Fine-tune include eaves and rakes. Project format 15 and existing links are unchanged.

**Verification.** Synthetic rotated, stepped, noisy and mixed roofs, detached neighbors, invalid evidence, cancellation, linked walls, cut lengths, project round trips, fallback 3D and both generated planner pages were checked in V8. Across 900 simulated rounded map outlines, 895 produced a joined draft compared with 588 previously. This measures model availability on those examples. Live address matching, service availability, visual browser rendering and field dimensions remain unverified. Verify pitches, overhangs, valleys and roof levels on site. Restore the source and generated pages together from 431a53a99dad2a12a27b91626fa3139e10117800 to roll back.

## Unified wall panel controls — December 21, 2026

R3 · compatible optional wall material labels in project format 15. The roof and wall sections now share one editor implementation with independent state. The former wall settings dialog has been removed. Live wall totals and warnings come from the existing panel layout. Expand the per-wall breakdown to see grouped order lengths and open a cut sheet. Visibility, selected-strip inspection and masonry editing stay separate from profile edits.

Wall gauge starts unspecified. A selected gauge and custom profile name travel through save/open, portable reports, wall sheets and the cut list. Older projects retain their widths and colors. Reference-only catalog choices do not modify the installed product. Neither panel quantities nor area formulas changed.

**Checks.** Exercised the bundled controls in V8 with a simulated DOM, including catalog coverage and pan options, reference products, finishes, custom entries, validation, undo, saved projects and roof isolation. Ran 25 targeted suites including the new wall material round-trip fixture. Replayed ten private drawing sheets from a blank project. Switching wall widths changed the wall count and restoring coverage restored it. Roof count and excluded masonry remained fixed. Checked wall selection, strip selection, CSV and HTML output and PDF wall page drawing commands. Windows blocked a visual browser check and native PDF export.

**Recovery.** Restore source files and both generated pages together from 6e30df036207abb93cc0cc20c90c02f12cab8690. Older readers can omit the new optional wall labels when re-saving.

## Unified roof panel controls — December 21, 2026

R3 · project format 15 unchanged. Roof panels now uses one inline editor for profile, pan, gauge, coverage, finish, maximum length and end allowance. Edits update the existing model and takeoff as they are made. Changing finish preserves the length override. Viewing a reference-only product leaves the installed roof unchanged. Custom profiles, existing color names, six classic colors, visibility, undo and wall catalog controls remain available. No change to the calculation formulas or the blank project start.

**Checks.** Exercised the compiled controls with a simulated DOM in V8. Checked available roof profiles and widths, pan options, catalog and classic finishes, unsupported references, validation, custom settings, undo snapshots, save/reopen and the independent wall picker. A ten-sheet raster replay confirmed that changing and restoring coverage changed and restored roof quantities while wall quantities stayed fixed. Both generated pages use the same editor. Browser layout and touch behavior remain unverified because the Windows browser launcher was unavailable.

**Recovery.** Restore the source modules, template, CSS and both generated pages from 1d2b313d552d3bc17315b7f6b69b3658540f9af1 together.

## Opening schedules and printed overhangs — December 21, 2026

R3 · project format 15 unchanged. Local image analysis matches obscured floor openings to a ruled schedule and independent evidence from elevations. It recognizes double doors and transom heights and can correct a window span merged with a nearby corner. The review lists marks and sheet numbers. Conflicts, missing measurements and height adjustments retain review flags. Explicit stud-face notes and section dimensions are recorded separately. The roof perimeter and individual plane estimates remain based on the trace. No client files, saved design, lookup by name, remote recognition or new storage.

**Checks.** Ran 24 targeted JavaScript suites in a V8 harness against the generated modules. Included synthetic dimension and table strokes, missing context, conflicting marks and heights, project round trips, geometry, scans, chimney cuts and panel calculations. Replayed ten rasterized sheets in normal and shuffled order from an empty project. Both runs retained 24 planes, 40 openings, 13 fitted sections and two chimneys, resolving five heights. Omitting the note and schedule restored all five flags and removed the typical note. Ordinary save/open retained drawing references. The portable model retained opening sizes and omitted private references by design.

**Limits.** A Windows launcher failure prevented a fresh browser upload, native PDF decoding and interactive 3D inspection. The V8 runner lacks the filesystem, browser network and URL APIs used by some unrelated fixtures. Resampling or increased contrast can hide scale strokes, marks or dimensions. The reader cannot assign a section to every eave or rake. Verify sills, offsets and cut dimensions against the original drawings and field conditions.

**Recovery.** Restore the modules and both generated HTML files from 686800d711e1c1a9bf1dae52b6e64d6a6c69b097 together.

## Scanned exterior details — December 21, 2026

R3 · project format 15. The scanner compares the floor plan, elevations and roof plan to fit supported wall steps, measure openings and overhangs, and match shafts and caps to roof penetrations. The drawing references flag inferred heights. The plan, 3D viewers and cut schedules share the chimney geometry. Penetrating panels remain full blanks for field cutting. Both web entry points use the same source modules. The main planner starts blank.

**Decision.** Use repeated stroke evidence for cropped bays and obscured pitch symbols. Require matching plan and elevation features for chimneys. Leave unsupported intersections and heights for review. The import runs locally with no saved design, project-specific filename match or network analysis. Older project versions preserve their original wall behavior.

**PASS** · 16 targeted suites against the bundled JavaScript modules in a V8 harness, including project migration, geometry, walls, openings, chimneys, pitches, overhangs, panel schedules and portable models. Replayed ten rasterized drawing sheets in two orders from a blank project. Both produced identical roof faces, walls, finishes and openings. The sample had 24 roof planes, 40 openings, 13 fitted wall sections and two chimneys. Save/open and portable-model round trips retained the counts and seven panel crossings. Checked CSV warnings, generated SVG preview geometry and both bundle entry points. No customer plans or model are included.

**NOT VERIFIED** · fresh browser PDF decoding, interactive WebGL and downloaded PDF appearance for this revision. The local Windows process launcher was unavailable. Recheck on desktop and mobile before using estimates. The project maintainer should compare each new set with elevations and field measurements. Raster resolution changed the typical overhang estimate by about an inch and changed one wall panel in the sample. Inferred sills, transoms, cap dimensions, finish classification and flashing require confirmation. No fabrication accuracy claim.

**Recovery checkpoint** · pre-detail-v14 at daa04cea09c162e60b5d6d9f1d72d2106bf24a7a. Restore the sources and both generated pages together. Keep version 15 files for a compatible reader when rolling back.

## Scan detail on high-density displays — December 18, 2026

R3. The hosted import fell back to an outline when display scaling softened the printed scale fraction in a JPEG 2000 scan. Only the temporary recognition canvases now preserve sharp edges on enlarged images, independently of screen zoom. Preview and report canvases keep their original settings. The analysis still requires a readable scale and consistent measurements. Recovery point 0db0cc1427fa77e841d405b9a0bd08d5a3dd3f63.

All 63 Node suites passed. Tests with the same ten-sheet drawing at pixel ratios 1, 1.65, 2 and 3 (phone) and reordered sheets at 1.5 produced matching roof polygons, pitches, heights and opening dimensions. Other scan qualities and symbols still require review.

## Automatic exteriors from scans — December 18, 2026

R3. **Build from PDF** reads compatible raster sheets directly, with no stored model or filename lookup. The scanner matches printed scales, pitched roof faces, floor walls, openings, supports and elevation heights. Low-confidence sets retain the outline workflow. Check the drawing references and review heights, overlapping roof sections, finishes and cuts before use. Version 14 and existing share URLs are unchanged. Recovery checkpoint 6247a25b59fa55fff298eccd9e736a3d19539860 includes the earlier outline reader. Restore those source files and both generated pages together.

Verified with a local ten-sheet scan and a renamed, reordered subset containing only the floor, roof and elevation sheets. The two imports produced identical roof polygons, pitch assignments and opening dimensions. Also tested Undo, saved models, PDF report reopening, legacy share links, blank startup and map workflows. All 63 Node suites passed. Page quality, layouts, scale captions, projection heights and hidden openings can affect results. Synthetic fixtures are included. Private plan sets are excluded.

## Scanned plans and dormer walls — December 18, 2026

R3. The hosted PDF reader now decodes JPEG 2000 sheets via OpenJPEG. The image-only workflow previews a proposed outline, accepts scale or measured width and creates a first-pass exterior. Opening scans with a portable model offers a separate editable import. Public paths and the blank start remain unchanged. No customer drawings or project examples are bundled with this change.

Project format 14 supports raised wall bases, sloped dormer cheeks and centered gables. Window sills retain their finished-floor reference. Wall cuts are measured from the low corner. The current reader accepts versions 2 through 14. Before rolling back to fa6d4effa81df774834ec7e10da63800e08042ab, retain the current reader for newer project files. The older planner cannot open version 14.

Verified 59 Node suites, a ten-sheet JPEG 2000 import, scaled 3D build, Undo, native and portable model round trips, blank startup at three viewport sizes, previous shared links, and desktop and phone map tests. The outline estimate needs review for mixed pitches, setbacks and openings.

## Blank planner startup — December 18, 2026

R2. The main page and downloadable planner open on the aerial map at step one with a blank address, no building and zero quantities. Removed the workshop image shown during loading. The shared viewer initializes from the shared project. Project format 13 and saved files are unchanged. Rollback checkpoint d3f75b5538782500b5854919a60490a6bf293e58.

Verified cold starts, reloads, empty project downloads, opening an existing project, creating a new building and reset at desktop, tablet and phone widths. The standalone file and source startup test passed. All 57 Node suites, desktop and mobile simulated Google workflows, and current and legacy shared routes passed.

## Auto-outline alignment and editing — December 18, 2026

R3. Main and satellite-test previews now offer **Fine-tune**. Existing project format 13, public URLs, sharing and product defaults are unchanged. Recovery checkpoint a77b4887244b399ea63786fb4eb182edfe42c23f. The update requires the standalone planner, shared planner and satellite-test assets together.

- The automatic pass checks smaller attached roof sections and uses sustained perimeter evidence to correct positions. Lidar and independent imagery are compared where available. Uncertain moves remain optional. Rejected proposals leave the original outline available. Map startup and address selection use immediate positioning to avoid an earlier zoom animation taking back control.
- Review the original boundary over available survey layers. Translate, rotate, shift edges, correct corners, calibrate from a measured horizontal edge, add projections and recesses, or set shape, rise and eave height. The preview recalculates geometry and internal roof lines. The satellite test can request the editor for a live preview token. Only the parent owns the coordinates, measurements and independent raster analysis. Photos, rasters, keys and temporary history are excluded from projects.
- Decision for RPES-GEO-001, 002, 005 and 006. Use geographic line intersections with bounded support, a comparison toggle and editable measurements. Avoid a blanket offset for every building. Lidar shifts are limited to 1.5 m per edge, image-only shifts to 1.05 m and maximum area change to 24%. Single optical contrast lines can be shadows and require explicit selection. Roof fitting now evaluates both ridge directions, shallow roofs and supported shed slopes. A requested gable can use a disclosed single ridge across multiple wings when separate wings cannot form a joined model.
- Verification PASS on 57 Node suites. Fixtures included rotations, reverse winding, interrupted edges, trees, alignment and area limits, 18 orientations of a small attached section, offsets, duplicate corner rejection, gables on offset wings, panel quantities and project round trips. Desktop and mobile checks covered the regular map and simulated satellite mode, edit, dismiss, reset, comparison, Undo, a calibrated roof with an extra projection, 3D build, SVG and CSV contents, save and reopen, legacy and shared URLs, and five PDF downloads. An Oregon lookup with live public records retained its original detected projection. Manual adjustment recalculated area and Undo restored it.
- Remaining risks RP-R001 and RP-R006. Imagery and lidar can disagree or be unavailable. Short edges, deep shadows, trees, different eave heights and complicated roofs may need manual work. Field accuracy, full device coverage and fabrication readiness are unverified. Project owners should confirm measurements on site and review the roof and cut list before ordering. Revisit automatic thresholds using measured samples.

## Photo camera alignment — December 18, 2026

The compatibility viewer now opens on the photographed wall. Switching between SVG and WebGL also translates the saved orbit angle so the same side stays in view. Verified with a local simulated example in Chrome with and without WebGL. Rollback checkpoint 4500e8a24ed9c0cda0aa2706b3862c50261fe94a.

## Build from photos — December 18, 2026

R3. Adds client-side wall photography to the planner and the shared full planner. Standard project format 13, URL routes, shared content and report format are unchanged. The rollback checkpoint is d1078f4f9442bdd073a672d4c44c283e993fbea1.

- Use one to eight exterior photos to estimate a rectangular house with user-supplied scale, roof and pitch, or map openings to existing walls. The default new model faces south at the map center. Verify every estimate before use.
- The browser suggests a wall frame, rectifies its perspective and detects rectangular windows, entry doors and garage doors. Review each wall and edit or exclude suggestions before applying. Accepted openings use the existing fit, overlap and panel rules. 3D includes optional glass, entry and garage faces. Report views retain conventional opening outlines.
- The external Street View link uses the selected wall position and orientation. No map imagery is analyzed by the photo workflow. The supplied photos are neither sent to a server nor written into projects or reports.
- All 55 suites passed, including generated wall fixtures, geometry, crop, wall winding, exclusions, overlap handling, roof alternatives, save and reopen, and both 3D renderers. Desktop and mobile browser checks covered new and existing models, invalid files, rescan, multiple photos, mirroring, replacement cancellation, Undo and reopening. A generated facade with three known openings was recognized at 20 test scales. A private simulated example retained its original roof and wall geometry and deducted the selected areas from wall coverage. Existing map and Google test workflows, legacy links, shared routes and all five PDF exports passed.
- Tests use generated images. Real-house accuracy remains unverified. Detection relies on contrast and geometry and can be wrong or incomplete. No private photos, example projects, map keys or addresses are included in this change.

## Auto-outline to 3D roof model — December 18, 2026

R3. Standard and Google satellite previews now offer **Build 3D** with estimated roof lines. **Use outline** keeps the tracing-only workflow. The model is an editable project with a retained guide, linked stepped walls, labelled planes and panel estimates. No change to project format 13, share URLs or purchasing functions. Pre-aerial-model checkpoint and rollback tree at 4ff3eb6e219dc7fb72bd6b537b0cf5aefd7a9b8e.

- Fit an orthogonal frame to near-square footprints. Coalesce aligned wall stations within 0.18 m, reconcile spans at 1 mm, limit vertex displacement to 0.65 m and preserve plan area. Convex roofs can use their actual angled supports. The upper envelope of inscribed roof forms defines the hips, valleys and ridges. Pair common segments in reverse order and reject unsupported geometry, mismatched coverage or shared roof heights disagreeing by more than 1 mm.
- Use independent public rasters in the browser. A robust fit compares height observations in feet with predicted runs in metres and reports pitch per 12. A clear brightness transition can suggest a rectangular gable when elevation is missing. Default assumptions, geometric corrections and field verification reminders are shown during review and recorded in project notes. No Google imagery is processed and no raster or key is included in the project. Only the independent lines enter the temporary preview.
- PASS — 50 suites including synthetic hip, flat, shed, gable and multi-wing shapes, clockwise and rotated rings, missing data, trim, project round trips, wall profiles, panels and fallback rendering. Intercepted desktop and mobile tests covered preview, switching, guide, Build 3D, save, reopen, Undo and credential isolation. Both regular map layouts, legacy links, shared project routes and five PDF exports passed. A real Oregon footprint produced an editable 3D draft in local browser testing.
- Hosted checks are recorded separately. No field verification. Aerial inference assumes connected geometry with one fitted pitch and wall height. It cannot establish every actual break, level, opening, overhang or material.

## Attached roof sections in Auto-outline — December 18, 2026

R3. The default map and Google satellite test now preview likely roof projections in cyan with an Original / With sections comparison. Only the displayed version enters Plan when accepted. The saved outline remains an editable guide. Project version 13, roof calculations, panel schedules, reports and share URLs are unchanged. Roll back by restoring the site tree at 63e6ad16f0f7811c65df49e426f3e0221d0d690b.

- Use the same public footprint selection, then request a bounded local extent from Oregon DOGAMI and OSIP or USGS NAIP within approximate coverage. No project files, credentials or typed address go to the detail services. There is no Google image processing. The height and photo checks have a shared 3.3 second deadline. A missing or inconclusive result preserves the footprint. Stale selections are discarded.
- Sample outward perpendicular to each wall in metres, check connected heights in feet and aerial color continuity, and reject uniform offsets, isolated objects, large area changes and invalid polygons. Right-angle projections can meet inside corners or adjoin other projections. A single usable layer can still produce a suggestion. Shadows, vegetation, gaps below the raster resolution and outdated surveys can give incorrect results. Verify with measured dimensions.
- PASS — 48 offline suites including raster decoding, request limits, cancellation, rotation, reversed winding, adjacent and recessed sections, trees, pavement and detached structures. Desktop and mobile browser emulation covered original and enhanced map previews, comparison, confirmation, save, undo and key isolation with intercepted services. Checked legacy and current shared routes and five PDF exports. A local real-data check recovered one missing projection using independent elevation and imagery.
- Hosted verification is recorded separately. No field survey or guarantee of coverage on other properties.

## Google satellite test for Auto-outline — December 18, 2026

R3. The hosted planner adds an opt-in Google Maps JavaScript API evaluation at `?google-test=1`. The default Esri experience, separate satellite shortcut, saved project version 13, pricing, panel math, reports and shared routes are unchanged. The downloadable copy links to the hosted test. Rollback source 8eed39c93cbe42f749416248b50489fdf3062305.

- The demo is for testing only. Each tester gets a personal [demo key](https://developers.google.com/maps/documentation/javascript/demo-key) and reviews the [demo terms](https://cloud.google.com/terms/maps-platform/demo-project-terms). No app-wide key, billing upgrade or credential distribution. The hosted test includes terms and privacy information. The script loads only after deliberate submission in a temporary, full-screen frame. Google receives the key via its official Maps JavaScript loader and handles satellite display. A browser key is visible to the testing browser. No credentials in project files, web storage, app links or frame messages.
- The map receives a center and zoom. Typed search goes to Esri. A click selects an area to query public records using the same WGS84 selection rules and source credits as the regular planner. Only a confirmed independent footprint enters Plan. No map pixels, Google place data, manual tracing tools or Google-derived geometry in project calculations. Close or End test removes the frame. The regular planner remains available if authentication fails, quotas are reached or records are missing.
- PASS — 45 suites, standard map desktop and mobile emulation, shared and legacy route checks and five PDF regression exports. Desktop and mobile emulation in tests/google-demo.cjs passed with intercepted requests and a simulated Maps API, including authentication failure, retry, address selection, preview, accept, save without key, Undo and close. Inspected the setup page locally.
- NOT VERIFIED — real authorization, Google imagery and coverage with a personal demo project. Hosted checks recorded separately. Check measured dimensions in the field.

## Auto-outline, aerial resolution and satellite comparison — December 18, 2026

R3. A neighborhood click moves the map closer. A roof click previews a candidate with source, plan area and replacement warning. Only an explicit confirmation adds an editable guide. One Undo restores the prior project. Trace rectangle uses an edge and perpendicular depth for an unmapped building. No automatic roof pitch, plane, order or cut quantities. File version 13, original drawings, calculator, branding and public routes are unchanged. Roll back to ee1289c135c1b7945a86881251f3c57c30292b4d.

- Esri address search and World Imagery remain in the app. Higher detail uses the availability grid and native tiles where possible, otherwise a geographically cropped parent. No map layer is requested on initial 3D load. Google Maps URLs opens a separate satellite comparison by center and zoom only when selected. No Google API key, embedding or Google image processing.
- A map click requests a Web Mercator OpenFreeMap tile. If needed the planner reads limited byte ranges of a current Overture building archive, then queries applicable Oregon and US records and OpenStreetMap Overpass. Public providers can see IP and the requested tile or location. Footprint fetches omit referrers, credentials, address, project data, photos and share keys. Source and licensing links are in Map sources. OpenFreeMap and OpenMapTiles use OpenStreetMap data, Overture buildings and Microsoft footprints use ODbL, and USA Structures is credited to ORNL / FEMA. See dataset terms for redistribution.
- Guides use WGS84 coordinates and existing local projection. A nearby candidate must be within 3 m. Incomplete rings, courtyards, ambiguous neighbors and clipped vector features can be skipped. Building parts, imagery offsets, additions, tree cover, age, coverage and overhangs can make a preview incomplete or inaccurate. Verify actual dimensions and pitch. The viewer requires modern browser support for streams, fetch cancellation and gzip to use every source. Missing coverage, timeouts and blocked providers leave manual tracing available.
- PASS before release — 45 automated suites, including offline provider, topology, binary decoder, tile fallback, rectangle and cancellation fixtures. Desktop and mobile emulation passed empty/offline, retry, fallback, undo, duplicate and project save/open flows. Browser checks with live services found downtown Salem, Salem Public Library and an individual Independence State Airport hangar. Overture located the library and downtown test building independently. Public GIS timeouts were observed. Legacy route / shared project checks and all five direct PDF exports passed.
- NOT VERIFIED — complete coverage, survey accuracy, every device and long-term availability of external services. Hosted verification is recorded separately after Pages deployment.

## Building logo on reports and panel cut lists — December 18, 2026

R3. A single embedded copy of the building appears on every generated PDF page, with a repeating header in browser prints and printable strip packets. Both cut list dialogs display the logo. All cuts PDF exports complete roof and canopy orders, wall elevations and strip details independently of the active display filter. CSV formats, original drawings, public routes, panel math, editable models and file version 13 are unchanged. Roll back to cde4d6aab578a059e9f52e44a06f0ad8bd1cf8a7.

PASS locally. All 40 automated suites, both PDF script syntax checks and original bookmark tests passed. Chrome checks covered five PDF modes, browser printing, a single strip, a packet and an offline packet. The 109 pages all contained the logo in the header. Two additional projects matched previous report text and panel counts, with the original attached drawing streams unchanged. The 51 separate cut pages matched their report counterparts. Hosted checks follow deployment.

## Building logo — December 18, 2026

R1. The user-supplied building replaces the previous symbol in the planner header, shared viewer and browser tab. The standalone HTML includes the original PNG for offline use. Shared views reference the same image from the assets directory. No change to projects, estimates, reports or URL handling.

PASS locally. All 40 suites passed. Browser checks verified the 64-pixel tab icon, header layouts at 21 widths between 320 and 1540 pixels, the downloaded image bytes, full planner, existing bookmarks and shared model with 326 panels. Hosted verification follows release. Restore the site at 294b6397ccfe2142c50a8d65b2a7e9aa10907187 to roll back.

## Get Your Sheet Together — December 18, 2026

Plan your entire metal exterior in one place

R3. The planner, shared viewer, printouts, PDF metadata, wall cut sheets, measured plans, download names and documentation now use the new identity. The panel library retains supplier URLs and product identifiers. Existing project links, attached drawings, file format 13, version 1 drawing fingerprints and quantities are unchanged. Earlier report covers are recognized by their panel summary labels. Restore the roof-planner subtree from 175120ddad6f68a17723a72f00e08b4fc1740285 to roll back. Historical tags are unchanged.

PASS locally. All 40 automated suites passed. Chrome checks covered standalone and shared headers from 320 to 1540 pixels, app download, touch-width and desktop imports, original files and older reports, editable project reopening, SVG, CSV and new PDF exports. The report checks included the name and slogan on every generated page, document metadata, embedded models and the original shared drawing page count. Hosted checks are recorded separately after deployment.

## New public address — December 18, 2026

R3. The planner and viewer are served from this repository at [Get Your Sheet Together](https://weserfishley1985.github.io/Get-Your-Sheet-Together/). The original application and viewer routes will forward to this site after hosted verification. The browser retains the fragment for existing project links. The public deployment contains the same encrypted project files as before. No change to model format, account, hosting provider, project data or calculations.

The deployed application files match the previous public planner at cf9203bab759e50640baea7c8727e70ea2bdabd0. To roll back, restore the two original HTML entry points and their build instructions from that revision in the original repository. Keep the new site available to anyone already using its links. Local and hosted results are recorded separately.

## Eave returns and masonry finishes — December 18, 2026

R3. Restore the roof-planner subtree at 0d81898cb3277696c80438205236791dd2504338 to roll back. Preserve version 13 files first. Version 13 adds a validated finish to exterior walls and retains older project formats 2–12. Portable reports accept versions 11–13 and remap wall references. Both planner builds use the same geometry. The saved shared project and its attached drawings are unchanged.

A unique mitered contour at an established gable corner supplies a return's pitch and elevation. The corner must match within half an inch and the miter runs must agree within 6% and half an inch. Depth is limited to 3–48 inches. Returns remain independent of wall tops. Check for flashing on short runs. Hatching is measured using elevation tags or facade corners and floor lines. Assignments require repeated stone or running-bond evidence and a horizontal boundary for base heights, or a scoped wall finish note. Installed material is clipped against openings and rooflines. The wall editor, both viewers, cut list, reports and reopened projects use the same assignments. No additional upload, service or persistence.

PASS locally. 39 automated suites cover calculation and validation, false and ambiguous details, different scales, rotated ridges, stepped walls, finish clipping, save/open and recovery. Chrome checks include fresh vector PDFs, a 125-page set in desktop, touch-width and shared planner modes, keyboard and touch changes, undo, CSV, SVG, full PDF and project and report reopening. Existing gable and single-slope imports, saved models and earlier reports were exercised separately. Hosted checks are recorded after deployment.

Inferred geometry and finishes remain estimates. The planner maintainer should add cases for partial-width masonry, scanned plans and obscured returns as examples become available. Review the actual drawings before ordering. Unconfirmed cladding remains siding. Multiple material bands, mixed finishes across a single wall and hidden roof transitions need manual review. The compatibility renderer approximates depth ordering of overlapping roofs. Site dimensions, physical-device coverage and fabrication accuracy remain unverified.

## Stepped walls and intersecting roof planes — December 18, 2026

R3. Project format 12 adds a stepped wall profile option and an explicit bounding-box reference for supports on irregular roof planes. Project files from versions 2–11 retain the prior measurement and support conventions. The portable PDF reader also accepts version 11 attachments. Roll back the roof-planner subtree to f838c00279f449fd04fb12c607e3e9accf73c216. Preserve any version 12 saves before rollback. Older builds cannot open them.

Both planners accept PDF sets of up to 250 pages, with the existing file size and resource bounds. **Build from PDF** traces exterior framing, aligns the roof underlay to multiple wall stations, matches individual pitch arrows to closed contours, and checks heights from datum labels and shared sloped edges. Separate low roofs and supports are estimates. Framing gaps, schedules and elevation tags can place upper and lower openings. Where an adjoining roof rake meets a higher recessed wall, the draft includes provisional gable infill strips and their sloped bottom cuts.

PASS locally on the release candidate. 36 Node suites cover existing calculations and new geometry, ambiguous or missing evidence, transforms, post rendering, slope cuts and versioned saves. Browser tests built a previously unseen multi-pitch plan set in desktop, touch-width and full shared modes with no external file requests. The generated project and full report reopened with matching roof and wall panel quantities. Undo, existing original drawings, saved models, earlier reports and synthetic new drawings were checked separately. Hosted verification is tracked separately.

The model is a scaled exterior estimate. Check any unmarked returns, junctions, gable infill, porch fascia, opening sills, other cladding materials and roof-edge labels. Supports are visual only. No change to the existing shared project, stored plans or access mechanism.

## Build from PDF — December 18, 2026

R3. Format 11 is unchanged. Roll back the roof-planner subtree to a6e65098af859d65e49d1c242559cfce43829d5d. Both pages use the same implementation. The original encrypted project and PDF are unchanged.

**Build from PDF** bypasses every saved-model and report match. The reader combines imperial text, displayed vector coordinates, floor, roof and elevation geometry, schedules and calibrated elevation pixels. It checks wall fit, overlapping openings and project validity before changing the workspace. A draft card identifies the starting measurements and links to assumptions, omissions and sources. Undo restores the previous project. Existing reviewed models and editable reports remain available through **Open project or plans**. The separate review action supports manual corrections.

PASS locally for the candidate. 31 Node suites including synthetic geometry, statement conflicts, nested rooms, opening fit, projected roof areas, page transforms, limits and save/open. Browser tests covered five fresh PDF sets with varied dimensions, pitch, gable orientation, hip outlines and a single slope. Two incomplete or inconsistent sets went to review. Desktop, touch-width compatibility mode and the full shared planner built two independent reference exteriors from raw PDFs. Tests checked saved geometry, takeoffs, cancellation, Undo, direct report download, reopening earlier reports, encrypted share controls and blocked external requests. Hosted verification is separate.

Scope is a planning estimate for a rectangular shell. Confirm scaled measurements, overhangs, secondary roofs, openings, supports, panel specifications and all revisions. Some marked elevation sets give an approximate rounded length. Image-only text, arbitrary roof networks, interiors and structural engineering are outside the automatic workflow. The draft uses 16-inch roof and siding presets independently of the drawing.

## PDF import and editable models — December 18, 2026

R3. Format 11, compatible with 2–10. Restore the roof-planner subtree from 65275a9b4335e8c0950ecc4a629410dd577b9c23 to recover the prior format 10 main app and the independent shared app. No change to the original encrypted project or drawings.

The main and shared entry points now build together. Both can open reviewed drawings and the selected older full reports. Exact drawing restoration still uses the local file. A second match requires the same drawing streams, text layout and annotation evidence. CAD review checks printed dimension chains and floor areas, then repeated roof ratios against measured elevation differences. Ambiguous results remain for manual review. Do not use a drawing name as approval to restore a model.

New full reports carry a size-limited, sanitized model. The importer validates the project and compares panel counts to the cover before offering to open it. This is a consistency check, not a digital signature. Other reports retain the print and PDF workflows. Verify field dimensions, trim and order lengths before purchasing.

PASS locally on the release candidate. Module checks, 26 Node suites, desktop and touch-width import of both source drawings, renamed copies, re-saved plan, 12 and 16 inch siding reports, gable report, downloadable PDF reopening, save and reopen, undo, CSV, SVG, encrypted share access and denied cases. Browser tests blocked external requests. Hosted release verification is tracked separately. No claim of support for arbitrary CAD conventions, optical character recognition or fabrication approval.


## Reviewed shed roofs and sloping windows — December 17, 2026

R3 candidate, project format 11. Rollback checkpoint `c84a65f4bb6a0a77ebfe8c7a0fd2fd7a7733d528` contains format 10. Restore its roof-planner subtree together. Keep original project files when moving between builds. Versions 2–10 still open in this build.

The original PDF unlocks the reviewed layout locally. Changed files take the ordinary review path. The review supplies the overhang, lower roof footprints, heights, pitch directions, post positions, openings and sheet references. Lower planes can overlap the main roof in plan because they occupy separate levels. They contribute their full panel runs and keep independent edges. Only the upper roof controls the wall tops. Posts are visual references. Tapered windows use separate jamb heights for wall areas, panel geometry and cuts. Their casing requires separate measurement.

PASS on the local candidate — module syntax, 22 Node suites, original and renamed PDF import, changed-byte rejection of the stored review, keyboard confirmation, desktop WebGL and narrow SVG compatibility views, undo, wall cut sheets, JSON save and reopen, roof CSV and SVG contents. The local copy with a bundled reader displayed the drawing sheets. The standalone build also built the reviewed model with the remote reader unavailable.

NOT VERIFIED — public deployment, hosted PDF reader and field fit. Check the scaled opening positions, roof datums, trim and manufacturing limits before fabrication. As with other drawing imports, map position is the placement reference only.

## Building trim — November 25, 2026

Project format 10, R3. Previous format 9 projects keep their eave/fascia settings. New selections cover opening casing, ridge caps and rake flashing. Ridge cap wings follow and clip to each pitched face, with one measured cap run per shared ridge segment. Window casing has four members, and each door or garage door has three. Full-width heads and window sills butt across the jambs. Incompatible ridges and casing that lacks clearance are excluded and identified for review. Material quantities include linear footage and stock pieces rounded up per run. Existing quote rates continue to use classified roof-edge footage. Actual laps, hems, end treatments and field fit require verification.

Regression checks covered analytical trim quantities, source geometry, old project migration, material reports, interactive settings, 3D mesh construction, and save/reopen. A DOM runtime exercised the compatibility viewer and a Three.js scene test checked mesh data. Native GPU appearance and fabricated fit remain unverified. Rollback is the unified format 9 source archive with SHA-256 bb2f67f20b3a2a8a1c5e31d89a39ceb34168ff28dc49b06cc4cd17318097b905 (source download widget).


## Unified planner and reviewed PDF import — November 25, 2026

Project format 9, R3. One entry point supports the workshop, a blank project, local drawings, saved projects, wall cut sheets, panel profiles, and reports. Exact reviewed PDFs unlock their saved dimensions and optional 3D project locally. Revised PDFs use regular drawing review. The PDF reader and map imagery may require network access. The embed and downloadable HTML are built from the same modules.

The original reviewed drawing passed an upload, build, wall cut sheet and JSON save check in a DOM harness. All 18 JavaScript regression suites passed. Field measurements and physical fit require verification.


## Wall panel cut sheets and section length matching — November 25, 2026

Private test build, project format 8, R3. The rollback source is the preceding plan-import source archive (format 7, SHA-256 `fac2970980b75f993b54217b92ca2b742ca200ea996dc76221b3727601deee3e`). The public GitHub Pages baseline is `bd14791`.

Cut sheets use installed strip coordinates, opening polygons and roof profiles. Length matching uses each surface independently and updates order quantities, material area and applicable existing roof pricing. Siding quantities are reported separately from roof pricing. The stock limit remains a warning for oversized blanks.

Calculation, project round-trip, diagram and export fixtures passed in an isolated JavaScript runtime. Browser printing and physical fit require verification. The installer must establish the bottom datum and check openings, coverage, allowance and manufacturing limits before cutting.


## Eave/rake overhangs and trim parts — October 30, 2026

| Field | Record |
| --- | --- |
| Scope | Selected exterior eave/rake incremental horizontal overhangs; connected collinear rake extension; eave and fascia parts with face heights, color, stock length, linear footage, piece counts and both 3D render paths. |
| Risk class | R3 — roof geometry, elevations, panels, dependent estimates and saved trim settings. |
| Geometry | Offset exterior edge lines and intersect adjacent edge lines; propagate shared endpoint changes, preserve original plane equations by recalculating the low-edge elevation reference, validate polygons and reject newly conflicting seams/corners. Pitches and wall footprints stay fixed. Additions are incremental, not absolute overhang settings. |
| Takeoff | Eave trim uses labeled eaves; fascia uses labeled eaves/rakes. Surface lengths use current pitch-derived heights; geographic duplicate edges counted once. Stock pieces round up per edge with no lap allowance or offcut reuse. |
| Verification | PASS: all existing geometry/data suites plus overhang/trim fixture for 12-inch eave and joined-rake offsets, surface-height preservation, shared ridge, changed area, trim lengths/pieces, input rejection and saved-state round trip. Local browser applied 12-inch eave extension to a 40 × 30 ft house: plan area changed from 1,200 to 1,240 sq ft; enabled trim showed 80 ft eave trim, 149.32 ft fascia and 8 rendered trim faces. Browser file round trip, mobile and WebGL visual checks NOT VERIFIED. |
| Limits | Four-foot maximum per addition, bounded acute corners, no manufacturer profile or fastener modeling. Simple trim faces, no dedicated trim pricing/PDF/CSV integration yet. Local testing build; public site unchanged. |
| Rollback | Commit a711016 / tag click-wall-tools-v2.1-2026-10-30. |

## Click-based wall and opening tools — October 30, 2026

| Field | Record |
| --- | --- |
| Scope | Two-point Plan wall drawing with cursor preview and 14-pixel wall-endpoint snap; clickable wall hit areas in Plan; click wall selection in WebGL and compatibility 3D; compact measured opening dialog; click-to-attach new walls at the nearer endpoint. |
| Risk class | R3 — point placement writes existing wall/opening geometry; schema stays version 6. |
| Interaction | Wall tools enter Locate/trace mode. Label and pitch steps retain roof-edge hit behavior. Escape/Cancel exits wall placement; switching to roof drawing, pan, auto-outline, project open, or typed builder cancels the wall tool. 3D click distinguishes a 6-pixel drag threshold. |
| Verification | PASS locally: syntax and all five geometry/data suites; browser click on compatibility 3D wall placed a visible window; two Plan clicks created a wall with measured length; Plan click on that wall placed a door, visible in 3D. WebGL interaction and mobile/touch NOT VERIFIED. |
| Limits | 3D starts additions from existing wall endpoints; free two-point drawing uses Plan. Opening confirmation remains measured and validated. Existing independent wall/roof constraints and full-height panel blank assumptions still apply. Local testing build; public deployment unchanged. |
| Rollback | Commit ab92e97 / tag walls-openings-v2.0-2026-10-30. |

## Independent walls and measured openings — October 30, 2026

| Field | Record |
| --- | --- |
| Scope | Typed standalone walls; initial attachment to existing structure wall endpoints; measured doors/windows on generated or standalone walls; opening removal, standalone-wall removal and Undo; map wall lines; 3D surface cutouts and frames. |
| Risk class | R3 — geometry, opening deductions, and project schema. |
| Data model | Version 6 stores independent geographic wall endpoints and wallOpenings keyed to stable wall IDs. Versions 2–5 remain readable. Imported malformed, missing-wall, outside-wall and overlapping openings are rejected. |
| Calculation | Net wall surface is decomposed around rectangular openings. Panel layout cells exclude holes; conservative full-height blanks with cutouts remain the ordering basis. Shared interior walls remain included. |
| Verification | PASS: geometry, project, section, wall-panel and new wall/opening fixtures; explicit 20 × 10 ft wall minus 3 × 7 door and 4 × 4 window gives 163 sq ft net area; serialized walls/openings round trip; local browser added a door and window to an existing house wall, attached a standalone return wall, and verified both visible openings after rotating compatibility 3D. Browser file round trip, small-screen interaction and WebGL visual rendering NOT VERIFIED for this local build. |
| Limits | No automatic attachment propagation, extension-roof creation, framing, trim quantities, glass/door objects, door swings, or PDF/CSV wall integration. Existing generated wall dimensions still follow their saved footprint. Local build only. |
| Rollback | Commit 1fbfa12 / tag wall-panels-v1.9-2026-10-30. |

## Vertical wall panel layouts — October 30, 2026

| Field | Record |
| --- | --- |
| Scope | Dedicated wall coverage, length limit, end allowance, color, visibility, gross area, blank area, per-wall quantities and cut list for generated building parts; wall seams in both renderers; optional saved wallPanels settings. |
| Risk class | R3 — new material calculations and optional project data. |
| Calculation | Each rectangular wall independently uses ceiling(width / coverage) panels; cut length is wall height plus allowance rounded upward to the next inch. Final coverage strip is clipped visually while full-width blanks count toward order area. Overlength panels remain flagged. |
| Verification | PASS: existing geometry, project and building-section suites; wall fixture verifies 40 × 30 ft, 10 ft high walls produce 48 panels at 36 inches, 1,400 sq ft gross area, allowances, inch rounding, maximum-length flags, width changes and settings round trip. Local browser confirms 48 wall-panel polylines and visible wall seams in compatibility 3D. WebGL visual test, responsive test, and browser file round trip for the new wall settings NOT VERIFIED. Local test build only. |
| Limits | Vertical rectangular walls only. Gable triangles excluded; windows, doors and shared interior walls not deducted. Wall quantities/prices are not integrated with quote/PDF or roof CSV exports. Wall footprints remain independent of manual roof edits. |
| Rollback | Commit d85b121 / tag building-sections-v1.8-2026-10-30. |

## Multiple named building sections — October 30, 2026

| Field | Record |
| --- | --- |
| Scope | Repeated typed section generation for bedroom, living room, garage, dining room, den, family room, office, and custom additions; independent dimensions, pitch, eave height and X/Y placement; multiple wall footprints in both 3D renderers. |
| Risk class | R3 — generated geometry and project data. |
| Data | Version 5 adds optional building.parts; single-footprint version-5 projects remain readable. Geographic coordinates remain authoritative for roofs. |
| Verification | PASS: syntax, existing geometry and project suites; three-section fixture with placement, heights, aggregate area, and complete part preservation; local browser added bedroom and garage, displayed both in compatibility 3D, downloaded project and reopened it with all four named planes intact. Small-screen interaction and WebGL visual rendering NOT VERIFIED. Public site unchanged. |
| Limits | Independent gable masses do not automatically merge overlapping roofs or remove interior walls. Manual roof edits do not propagate to rectangular wall footprints. This is a local testing build. |
| Rollback | Commit 6e56755 / tag gable-ridge-correction-v1.7.3-2026-10-30. |

## Correct gable ridge orientation — October 30, 2026

| Field | Record |
| --- | --- |
| Scope | Corrected the typed gable-house template's per-plane downslope bearings. Generated planes now rise from both exterior eaves to the common ridge, rather than forming a center valley. |
| Risk class | R3 — generated pitch direction, roof elevation, panel runs, and 3D geometry. |
| Verification | PASS locally: deterministic fixture asserts 10 ft eaves and a 17 ft 6 in shared ridge for a 40 × 30 ft, 6/12 gable; geometry and project suites pass; compatibility renderer visually inspected at two rotations with panel layout enabled. Existing already-generated local geometry must be regenerated to use the corrected bearings. |
| Rollback | Tag `interactive-compatibility-3d-v1.7.2-2026-10-30` |

## WebGL-free 3D compatibility preview — October 30, 2026

| Field | Record |
| --- | --- |
| Scope | SVG isometric 3D fallback when the primary WebGL viewer cannot initialize. It renders the same plane surfaces, pitch-derived heights, generated walls, and optional panel outlines used by the current project state, with drag rotation and scroll/pinch zoom. |
| Risk class | R2 — rendering fallback only; it does not write geometry or alter estimation inputs. |
| Behavior | The primary WebGL viewer remains preferred. On initialization failure, the application shows an explicit compatibility-preview notice instead of a blank/unavailable 3D area. 3D report image capture remains a WebGL-only capability. |
| Verification | PASS locally: JavaScript syntax and geometry/project suites; a generated 40 × 30 ft, 6/12 gable house switched from a failed WebGL renderer to the visible compatibility 3D preview in the in-app browser. Hosted GitHub Pages is unchanged. |
| Rollback | Tag `typed-house-builder-v1.7-2026-10-30` |

## Typed gable-house builder — October 30, 2026

| Field | Record |
| --- | --- |
| Scope | A **Build by dimensions** workflow for a width, depth, wall/eave height, and pitch input; two connected editable gable roof planes; immediate ridge/eave/rake labeling; saved building footprint/wall-height state; and simple 3D exterior walls beneath the generated roof. |
| Risk class | R3 — generated topology, project schema, 3D presentation, and dependent estimates. |
| Geometry rule | Inputs create a north/south gable template centered on the current map view. The shared ridge is represented by common geographic vertices and is accepted only when the two entered pitched surfaces align. Every generated point, edge, and plane remains editable through the established drawing tools. |
| Data model | Project-file version 5 adds an optional `building` footprint and wall/eave-height record. Versions 2–4 load with no generated-building record and retain their existing geometry. |
| Safety rule | The builder is a geometric starter, not a framing, structural, survey, code, fabrication, or field-verification tool. It does not alter an entered pitch or size to force a junction. |
| Verification | PASS locally: JavaScript syntax; deterministic 40 × 30 ft template fixture with correct 1,200 sq ft footprint, sloped surface, edge labels, and aligned shared ridge; version-5 save/load fixture; browser generation from typed 48 × 32 ft, 11 ft wall, 7/12 pitch inputs produced two editable 889 sq ft planes, 1,536 sq ft plan area, one aligned 3D junction, 48 ft ridge, 96 ft eaves, and 72 calculated panels. The headless test browser cannot render WebGL, so generated 3D walls are NOT VERIFIED visually. Hosted GitHub Pages is unchanged and NOT VERIFIED for this local change. |
| Rollback | Published commit `f68b69d` / tag `predictive-snapping-v1.6-2026-09-28` |

## Predictive roof snapping and immediate edge editing — September 28, 2026

| Field | Record |
| --- | --- |
| Scope | Immediate roof-edge selection and labeling; live edge-total refresh; ranked snapping to shared roof points, roof edges/intersections, outline geometry, and optional 1-foot recommended grid points; visible snap destination; larger transparent touch hit areas; two-plane shared-corner junction reconciliation. |
| Risk class | R3 — topology mutation, pitched geometry, 3D output, and dependent estimates. |
| Interaction rule | A selected edge remains selected while its label is written on `input` and `change`; the map, tooltip, and combined edge totals refresh in the same render cycle. Auto Snap may be disabled or bypassed with Alt for intentional free placement. |
| Geometry rule | Shared geometry wins over visual-grid suggestions. The solver projects a valid two-plane shared corner onto the exact intersection line, while retaining pitch and eave elevation. Invalid or over-bounded constraints stay visibly unresolved. |
| Mobile rule | Visible handles remain compact while their transparent interactive areas are 44 × 44 pixels. Nearby targets use a larger coarse-pointer search radius and show the intended landing point while drawing or dragging. |
| Verification | PASS locally: JavaScript syntax; full geometry regression including two- and three-plane solving, pitch/eave preservation, conflict retention, and cross-polygon rejection; version-4 project round trip including `gridSnap`; immediate first-selection edge relabel plus live Ridge total in browser; 390 × 844 responsive control inspection; no browser console warnings/errors. Hosted GitHub Pages verification is pending deployment. |
| Open limits | This remains a local, bounded constraint solver rather than a global roof-network optimizer. A grid point is a recommendation, not a measurement source; field verification is still required. |
| Rollback | Tag `junction-solver-v1.5-2026-09-23` |

## Tolerance-bounded topology and multi-plane junction solver — September 23, 2026

| Field | Record |
| --- | --- |
| Scope | Configurable 0.5–24 inch junction-snap tolerance; nearby cross-plane vertex clustering; insertion of a shared vertex where a plane corner terminates near another plane edge; pitch-equation reconciliation of shared edges; least-squares XYZ solution for corners shared by three or more planes; named conflict diagnostics; 3D conflict markers |
| Risk class | R3 — topology mutation, pitched geometry, 3D output, and every dependent measurement/takeoff calculation |
| Topology rule | Only vertices on different planes participate. Nearby vertices share one geographic coordinate. A vertex near the interior of another plane edge is inserted into that edge so the connection is topological rather than merely visual. Ambiguous clusters containing multiple corners from the same face are not auto-collapsed. |
| Geometry rule | Nonparallel two-plane edges use the exact intersection of their entered plane equations. Parallel planes with inconsistent entered elevations remain unresolved. Three-or-more-plane corners use a full-rank least-squares XY solution and are accepted only when all resulting heights agree within 1 inch. Pitch and eave elevation are never changed. |
| Safety rule | Proximity repair is limited by the user-selected tolerance. Plane-intersection movement remains capped at 6 feet per pass. Rank-deficient, residual-conflicting, oversized, or polygon-invalid solutions remain unresolved; invalid polygon changes restore the pre-solve geometry. |
| Recalculation rule | Manual corner, edge, and plane drags invoke the same solver, then rebuild the summary, panels, measurements, edge totals, and 3D model through the existing render path. |
| Verification | PASS locally: module syntax; prior geometry and project suites; near-edge gap closure; vertex-on-edge insertion; exact shared-key creation; pitch preservation; solvable three-plane junction; unsolvable parallel three-plane conflict retention; project save/open preservation of snap tolerance. Browser: two adjoining planes reported one aligned junction and rendered one continuous 3D seam; no console warnings/errors. Small-screen interaction and hosted GitHub Pages are NOT VERIFIED for this local change. |
| Open limits | This is a bounded local constraint solver, not a global nonlinear roof-network optimizer. Collinear/rank-deficient three-plane systems and mutually inconsistent entered constraints remain warnings. Automatic topology repair does not infer which separated edges were intended to meet beyond the configured proximity tolerance. |
| Rollback | Tag `estimating-reports-v1.4-2026-09-23` |

## Complete project files and estimating reports — September 23, 2026

| Field | Record |
| --- | --- |
| Scope | Complete Save/Open restoration; stable geometry IDs; customer, quote, material, and pricing state; always-visible ridge/hip/valley/rake/eave totals; configurable print/PDF reports; five 3D report views with optional calculated panel layout |
| Risk class | R3 — project schema, calculation reporting, imports/exports, and 3D capture. Pricing is an estimator input, not an ordering or payment system. |
| Data model | Project-file version 4. Versions 2 and 3 migrate with safe defaults. Derived areas, edge totals, panels, cuts, pricing, and report content are recalculated from the restored geometry and current settings rather than trusted as stale saved totals. |
| Pricing rule | Panel material uses ordered blank area × entered price per square foot. Each trim category uses its live deduplicated linear footage × its entered rate. Accessories use entered quantity × unit price. Tax applies to the calculated subtotal. |
| Verification | PASS locally: module syntax; existing geometry suite; version-4 nontrivial multi-plane JSON round trip; stable IDs, selections, map/3D state, labels, pitches, materials and quote data; legacy migration and invalid-input rejection; report/pricing fixtures; browser project open; restored workflow step, panel visibility, totals, selected plane and 3D view; five-view report capture without console warnings/errors; 600 × 900 responsive control check. Browser download initiation passed. Hosted deployment is NOT VERIFIED and is not part of this local change yet. |
| Open limits | Reports use the browser print dialog for Save as PDF. Pricing is user-entered and has no catalog, inventory, payment, tax-jurisdiction, or manufacturer-rule integration. Panel overrides are reserved in the schema but arbitrary per-panel editing is not implemented. Browser-generated PDFs can vary slightly by print engine. |
| Rollback | Tag `connected-geometry-v1.3-2026-09-23` |

## Connected plane editing and safe junction solver — September 23, 2026

| Field | Record |
| --- | --- |
| Scope | Connected corner propagation; draggable edges and whole planes; optional automatic pitched-junction reconciliation; refined 3D materials, fascia depth, lighting, and shadows |
| Risk class | R3 — geometry mutation, 3D output, and takeoff recalculation |
| Constraint rule | Exact shared geographic endpoints define a connection. Manual corner, edge, and plane moves propagate to every face using those endpoints. |
| Solver rule | Parallel surface offsets reconcile by changing the non-selected plane’s vertical reference. Nonparallel surfaces project the shared endpoints onto the mathematical surface-intersection line. Entered pitch is never changed. |
| Safety rule | Automatic horizontal movement is capped at 6 feet per solver pass. Invalid polygons are restored. Oversized, ambiguous, or unresolved constraints remain highlighted for manual adjustment. |
| Verification | PASS locally: syntax, deterministic geometry including anchored height and pitched-intersection solutions, edge dragging, whole-plane dragging with connected-neighbor propagation, aligned junction retention, 3D rendering, and no browser console warnings/errors. Save/open round trip, small-screen interaction, and deployed GitHub Pages are NOT VERIFIED for this release. |
| Open limits | Constraint ordering is deterministic but not a global least-squares solve. Networks with competing three-or-more-plane constraints may require manual adjustment. Only exact shared edges participate. |
| Rollback | Tag `geometry-foundation-v1.2-2026-09-23` |

## Outline/plane separation and pitched-junction validation — September 23, 2026

| Field | Record |
| --- | --- |
| Scope | Separate overall roof boundary from individual roof planes; segment and vertex snapping; first-click roof-line selection; pitch-aware shared-edge validation; 3D conflict display |
| Risk class | R3 — geometry, project schema, and 3D behavior |
| Data model | Project-file version 3 adds `outlines`; version 2 files migrate with an empty outline collection |
| Geometry rule | Overall outlines are snap guides only and never contribute area, panels, cut lists, exports, or 3D meshes. Each authored roof plane remains independently authoritative. |
| Junction rule | Planes are adjoining only when they share the same two geographic edge endpoints. Both plane equations are evaluated at both endpoints. Agreement within 1 inch is aligned; a constant mismatch is an offset; varying mismatch is a pitch/direction conflict. |
| Safety behavior | The system reports and visualizes unresolved junctions instead of moving vertices, changing pitch, or manufacturing a watertight model that does not match user input. |
| Verification | PASS locally: module syntax, deterministic geometry regression, manual plane drawing, vertex snapping across adjoining planes, aligned-junction detection, pitch-conflict detection, first-click line highlight, line relabeling, live address suggestions, 3D rendering with a visible unresolved gap, and project-save initiation. Public auto-outline returned its documented manual fallback during this run. Project-open round trip, small-screen interaction, and deployed GitHub Pages remain NOT VERIFIED. |
| Open limits | Arbitrary pitched-surface intersection solving, topology repair, overlap detection, and constraint propagation are not implemented. Snapping is proximity-based assistance and does not certify measurements. |
| Rollback | Tag `assisted-tracing-v1.1-2026-09-22` |

## Assisted tracing and measured roof lines — September 22, 2026

| Field | Record |
| --- | --- |
| Scope | Address type-ahead, click-to-add public building footprints, selectable roof lines, typed feet/inches, retained corner dragging |
| Risk class | R3 — geometry changes and external footprint dependency |
| Data model | Project-file version remains 2; outlines and typed dimensions resolve to the existing geographic plane geometry |
| External assumptions | Esri address suggestions and Overpass/OpenStreetMap building footprints are public network dependencies; coverage, accuracy, quotas, and availability vary |
| Measurement rule | Entered roof-line length moves the second endpoint along the existing line direction. The entered value is the pitch-aware surface length for the selected plane. All dependent totals recalculate from the resulting coordinates. |
| Safe fallback | Manual Draw plane remains available when no public footprint exists or the outline service is unavailable |
| Verification | PASS locally and on GitHub Pages: module syntax; deterministic geometry regression including flat and pitch-aware line resizing; Esri type-ahead; selecting a suggestion; click-to-add a real public footprint; clickable dimension labels; line relabel to Ridge; typed 10 ft 6 in measurement; recalculation; no browser warnings/errors. GitHub Actions run 35796839523 passed and deployed commit `3d31b1c`. Small-screen interaction remains NOT VERIFIED for this release. |
| Open limits | Automatic outline uses mapped building footprints, not aerial-image roof segmentation. It normally supplies an exterior footprint; users still define individual roof planes and label their shared/internal edges. Field verification remains required. |
| Rollback | Baseline tag `baseline-v1.0-2026-09-22`; last deployed GitHub revision before this release |

Decision: use public mapped footprints as an editable starting outline because reliable browser-only roof segmentation is not available from the current free imagery stack. Keep manual tracing authoritative and do not imply that footprint data identifies ridge geometry, overhangs, pitch, or imagery-visible roof edges.

## 2026-11-25 · Manufacturer pan-style preview

Private development preview, project format 9. The roof and wall materials store their pan styles independently. The catalog enables styles from each product's published options. Easy-Lock uses its 1-inch lock, 3/8-inch crown and the manufacturer's width-dependent accent-rib count. A finish sample and both building renderers share the installed section. Minor undimensioned folds and digital colors are visual approximations. The manufacturer's catalog image, where available, shows its own example finish. Older project formats remain readable. Version 8 catalog profiles keep a flat face where the manufacturer offers it, otherwise the current listed default applies.

The module tests cover product-specific choices, all catalog widths, standing and vertical folds, cutouts, the 24-inch corrugated lap, style persistence, independent roof and wall settings, and takeoff invariance. The drawing-import regression uses a previously reviewed building. Chrome/WebGL and phone appearance require a device check. The prior private preview is the recovery point. Category R3.

## 2026-11-25 · Shared 3D viewer

The first render used to erase the toolbar before either viewer could draw. The renderer now updates the hint within the toolbar. The Panels & 3D workflow button also selects the viewport. The shareable preview starts on a generic 32 × 24 ft gable workshop with independent roof and wall profiles, plus a blank-project action. Saved-file camera and view restoration use the original project state. An initial SVG of the sample is included while the interactive renderer starts. WebGL initialization and draw errors can switch to the interactive SVG viewer. The 3D viewport fits the available width and height. Rendering and orbit were exercised in a DOM harness. Device-level WebGL rendering remains to be checked.

## 2026-11-25 · Workflow startup fix

Resolved the exception from binding all five workflow buttons through a single-element selector. The shared workshop runs in 3D from first load. Applying a profile in the 3D view preserves the viewing distance. The compatibility camera and opening still now show the door, garage opening and window. Project replacement uses an in-app confirmation so an embedded browser can display both actions.

The complete downloaded HTML, inline Leaflet and app scripts were run in a browser-DOM test harness with the compatibility renderer. The previous build reproduced the reported startup exception. The corrected build reached Step 5, drew the model, responded to orbit and zoom, switched Plan and 3D, applied a pan style, canceled and confirmed a blank project, and generated another house. A browser smoke page is included under tests/planner-startup.html for serving alongside dist. Device-level Chrome and WebGL pixel checks remain open.
