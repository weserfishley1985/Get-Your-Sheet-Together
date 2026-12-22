# Taylor Panel Lab — earlier links

[Open Taylor Panel Lab](https://weserfishley1985.github.io/Taylor-Panel-Lab/) · [Current source](https://github.com/weserfishley1985/Taylor-Panel-Lab)

This repository keeps existing links working. The planner, shared project and Woodcrafters entry pages forward to the matching Taylor Panel Lab pages. Preserve these pages, their GitHub Pages deployment, all existing project files and the direct PDF download. Keep link fragments out of public files. The build here writes a local preview. Use the current source for new releases.

The notes below describe the earlier release.

---

# Taylor Panel Lab

Plan your entire metal exterior in one place

Build a 3D exterior from blueprints or house photos, or trace the roof over aerial imagery. Choose roof and wall panels, review openings and masonry, then download cut lists and project reports.

The main planner starts with an empty project on the **Locate & trace** map every time it loads. Use **Open project or plans** to resume a saved project. Save your work before refreshing. Links to shared projects open the project they were created for.

## Scanned blueprints

Choose **Build from PDF** and select the original drawing set. The planner processes it locally. On supported image-only PDFs it checks the first 16 sheets for matching floor, roof and elevation views. It reads pitch triangles, roof boundaries, seam directions, wall lines, opening marks and printed scale labels. It then builds an editable exterior including detected gables, dormers, canopies, windows, doors, garage doors and porch posts. Use **Drawing references** to review the estimated dimensions and source sheets. **Undo** returns to the previous project.

**Printed sizes and overhangs.** Start a blank project and choose **Build from PDF** with the full drawing set. On supported scans the planner checks uncertain opening heights against floor symbols, ruled schedules and elevations. Open **Review drawing references** to see the schedule sheet, mark and size. Heights include a supported transom. Window sills can still be estimated. For a window touching a corner, the schedule and matching units can correct an oversized traced gap while keeping the window centered.

The scan reader recognizes common block lettering, consecutive single-letter window marks and single-digit door marks. It looks for mark, size and description columns with whole feet and inches, including double leaves. Unreadable or contradictory evidence stays flagged. The reader checks typical overhang notes from the stud face separately from dimensioned eave sections. Each printed reference names its sheet. Determine where each detail applies before using quantities. Plane offsets remain measured from the traced drawing, including at porches and posts. Adding the printed dimension again would extend an already drawn roof.

For matching roof and elevation drawings, the planner fits stepped eaves, dormer sides, porch returns and rake intersections. **Drawing references** lists wall numbers, opening sizes, window sills, inferred heights and overhang estimates by plane. An overhang beyond a line of posts and a roof projection from a wall are separate measurements. A chimney requires a matching shaft and cap in an elevation. The model can show a sided or masonry chimney and a related angled fireplace. Roof panels crossing a chimney stay at full length in the cut list with a field-cut warning.

New saves use project format 15. Existing project versions 2–14 and previous PDF model versions 11–14 remain readable. Keep a full project save for the source notes. PDF reports carry a reduced, editable model.

The automatic scan workflow works best on straight, high-contrast drawings with bold closed roof faces, directional hatching, proportional pitch triangles, paired wall strokes and clearly framed elevations with visible grade lines. It recognizes underlined scale captions for ⅛″ and ¼″ per foot. Keep the original paper size. It needs a matching pair of elevations on a sheet to confirm height and scale. It estimates wall and opening heights where a porch or roof hides the elevation. Verify steps, returns, overhangs, sills, headers, trim and cuts. Review fireplaces, chimneys, penetrations and masonry separately. Interior framing is outside the exterior draft.

If the evidence is insufficient, the planner offers a simpler outline. Check the highlighted sheet. You can select any sheet, use **Auto-trace sheet**, or choose **Trace corners** and mark up to 36 corners in order.

Choose the scale printed below the roof drawing. If the scan was resized, enter the measured full left-to-right width of the highlighted outline in feet instead. Check the resulting depth, roof form, pitch and eave height, then select **Build outline in 3D**. The planner uses this perimeter for the walls and estimates the roof using one pitch. A title block or other drawing can resemble a roof. Review the result against the plan, especially mixed pitches, porch setbacks, dormers and openings. Use **Enter measurements instead** for manual entry.

If an image-only PDF includes an editable planner attachment named `roof-planner-model.json`, choose **Open project or plans** and then **Open saved 3D model**. The planner checks the model format and imports the geometry at a neutral location. Compare the model to the sheets to confirm it matches the current drawing revision. **Build from PDF** still works independently of any attachments. Use **Save project** to retain your changes.

## Fine-tune an automatic outline

Find the address, choose **Auto-outline** and click inside the roof. Check the selected property before accepting it. Use **Original** to compare the mapped footprint with the suggested outline. **Fine-tune** opens a temporary editor in either map workflow.

- **Outline** moves the roof with its center handle or fixed steps in inches. Extend or inset every edge by the step, rotate the roof or drag a corner. Corner drags normally move the adjoining edges together. Free corner mode permits non-square outlines.
- **Edge** selects one side by number or by tapping the boundary. Move the blue handle, enter an inward or outward step, or calibrate the whole outline by entering one measured horizontal edge length in feet and using **Scale whole roof**. This rescales both dimensions equally. Use **Add projection or recess** to enter a distance from the first corner, width and signed depth in feet. A negative depth creates a recess. Short sections, strong shadows and trees may hide an edge or create a false one. Suggested per-edge moves need your approval.
- **Roof** compares automatic, hip, flat and both gable directions. Set a common rise per 12 and eave height in feet. Some multi-wing roofs have no continuous gable solution for a given direction. The preview discloses when it uses a single ridge clipped to the perimeter. Complex roofs may need individually drawn planes or changes in the main editor.

Switch the background between Esri imagery and available independent imagery or Oregon lidar. The lidar view is relative, and trees also appear as high points. The layers can represent different dates and locations. The Google test opens these same independent editing layers. The app does not extract Google map pixels. Zoom in to separate nearby handles. **Original** and **Roof lines** control the comparison overlays.

**Undo edit** steps through local adjustments. **Reset** restores the opening preview. Close the editor to discard pending edits, or choose **Apply preview** to return to the map. Then select **Build 3D** for a draft or **Use outline** for a guide. A guide remains available when the planner cannot join the planes. Changes to a guide alone do not rebuild an existing model. Save any prior work before replacement. Check measured lengths, eaves, overhangs and roof breaks on site.

## Build from exterior photos

Choose **Build from photos**. In the shared viewer, open **Full planner** first. Select up to eight JPEG, PNG or WebP photos, each up to 24 MB and 56 megapixels. Use photos you took or have permission to analyze. Stand square to each wall and include both sides, the eave and the ground.

- **New rectangular house** starts at the current map center with the front facing south. Set a measured eave height. Clear front and side photos can suggest the two lengths from proportions. Enter missing dimensions and correct the estimates. Choose a hip, gable or flat roof and set the pitch. The default materials are 16-inch Versa-Span roofing and light 16-inch board and batten siding.
- **Current model** uses its existing walls and roof. For a house with several wings, first build the structure with Auto-outline, a plan or manual tools. Select the matching wall from the diagram or list. Assign a wall to each additional photo.
- Check the yellow wall frame. If needed, choose **Mark corners** and tap the two eave corners left to right, then the two ground corners right to left. Use **Use full photo** for an image already cropped to one wall. Changing placement, framing or scale can rescan the image and reset edited rows.
- Review the blue openings. Edit, deselect or add entries and use **Mirror placement** if necessary. Measurements in feet start at the left edge of the framed wall as seen from outside. Sill height is measured up from the ground. Confirm to update the 3D model and wall cut calculations together. Undo restores the earlier project. **Save project** stores editable geometry and notes. Photos stay on the device and are omitted from saved and shared projects.

The detector looks for contrasting rectangular openings. Trees, trim, reflections, low contrast, oblique views and extra stories can cause missed or incorrect openings. It cannot infer hidden faces, arbitrary roof geometry, overhangs, real scale or pitch from one image. Check all dimensions on site before ordering. For an existing model, **View in Google Street View** opens an external panorama near the selected wall when available. That link sends the requested viewpoint and heading to Google. The planner does not import or analyze Google imagery. See [Street View policies](https://developers.google.com/maps/documentation/streetview/policies).

## Build directly from blueprints

Choose **Build from PDF** and select the original drawing set. In the shared viewer, open **Full planner** first. This command reads the displayed sheets locally, bypassing the reviewed drawing library, saved projects and model attachments. When the measurements agree it starts a new editable exterior model in 3D. **Undo** brings back the preceding project. **Save project** downloads a local copy. The published link remains unchanged.

For best results include a dimensioned floor plan, roof plan and the four exterior elevations in one PDF with searchable imperial measurements. Include the foundation sheet for canopy posts. The reader can combine dimension chains, labels, scaled linework, opening schedules and some rendered elevation outlines. A labeled footprint uses width × depth, with width east–west. Each wall's opening offsets run from left to right when facing that wall from outside. Keep dimensions and pitch labels legible and include the plotted scale for each view.

The draft card opens **Drawing references** with measurements, assumptions and omissions. Check the roof edges and slopes, overhangs, supports, openings and any markup before relying on panel counts. The starting products are 16-inch Versa-Span and 16-inch Polar White Board and Batten. These are editable defaults. Check all product settings against the job specifications.

The reader accepts up to 250 sheets and 64 MB, with separate text, annotation and linework limits. It can build a rectangular exterior with a single-slope, flat, centered gable or equal-pitch hip roof. Some single-slope roof sets also support independent lower canopies and posts. Four labeled compass elevations can support a scaled gable estimate with readable eave, peak and pitch text. The length estimate rounds to a foot.

For stepped houses with multiple pitches, include the scaled first-floor framing outlines, a roof plan with directional slope arrows and closed roof outlines over the floor underlay, and labeled elevation heights. Matching exterior corners align the sheets. The highest ridge sets the height of the longest shared ridge. Heights propagate along adjoining roof edges. Detached lower roofs use an estimated wall level checked against post height. Floor plans, schedules and exterior elevation tags locate openings on multiple levels. Gable infill above a shorter roof appears separately on the wall cut list where the rake and recessed wall can be matched.

### Roof returns and wall finishes

The planner can recognize a closed return where a 45° miter meets a gable rake and eave. A measured rectangular roof with a centered ridge or a registered multi-pitch roof can supply the pitch and height. The return appears as its own plane with separate cuts in the roof list. Check whether narrow strips need panels or flashing. Unmatched details may be omitted.

The reader checks scaled vector elevations for irregular stone hatching or staggered brick and block courses. A continuous cap can locate the top of a masonry base. Specific finish notes such as “East wall finish — stone veneer” and “South wall finish — 36″ brick wainscot” can also assign a finish. General masonry specifications do not identify exterior finishes. The draft retains siding when it cannot confirm masonry. Raster images alone cannot determine finishes.

Choose **Review drawing references** and then **Review wall finishes**, or use **Wall finishes & masonry** under Wall panels. Select **Siding**, **Masonry**, or **Siding over masonry** for each wall. Enter a base height in feet for a split finish and select **Apply finishes**. **Undo** reverses the change. Masonry appears in tan. Siding quantities exclude masonry and openings. Cut heights on mixed walls start at the top of the masonry. Check concealed transitions. Upper gable infill is still estimated as siding. Partial-width veneer, alternating materials on the same wall and irregular transitions require separate review.

Review all scaled geometry. Roof area includes overlapping roof planes. The draft represents the exterior envelope and excludes interiors, framing, chimneys and handwritten revisions. Image-only scans, missing annotation layers, unconventional scales, irregular footprints, multiple buildings and unresolvable roof intersections may need manual input. The review form remains available if a complete layout cannot be validated.

## Open a plan or a saved project

Choose **Open project or plans**, or drop a file on the workspace. Files are read locally. Save any work you want to keep before replacing a project.

- **Reviewed drawings.** Choose **Open saved 3D model**, then **Open project** if prompted. A renamed original works offline. The online planner can also recognize a losslessly re-saved copy when all drawing streams, text positions and markups still match. Verify revisions against the drawings.
- **Drawing review.** Use the review form to change measurements or append a building. Check roof heights, overhangs, supports and selected openings. Select the confirmation box and choose **Add building to project**. For a tapered opening the two heights follow the wall direction. Review angled casing separately.
- **Unfamiliar drawings.** Opening or dropping a new PDF also tries to build an exterior draft. Choose **Import building plans** to review before adding a section. PNG, JPEG and WebP images open for review.
- **Panel cut lists.** Open **Cut list** and choose **All cuts PDF** for the complete roof, canopy and wall schedules, including wall elevations and strip details. The button includes every section even when the screen is filtered. **Export all CSV** keeps the data in plain text. Generated PDF and print pages use the building logo. Original blueprint pages stay unchanged.
- **Project PDFs.** The online **Download PDF** command with **Full project report** includes an editable model attachment. Open that PDF through the same file picker. Some older reports can be matched by the complete printed schedules. For other reports without a model, use the original blueprints or project JSON. Printing a PDF again or flattening it may discard the attachment.
- **Backups.** Choose **Save project** to keep the complete workspace, original map placement, quote and drawing references. A PDF model contains geometry, labels, openings and panel settings at a neutral origin. The visible report can still contain pricing, customer information and source sheets. Share accordingly.

## Rebuild the hosted pages

Run `node build-standalone.mjs` with Node 22 or newer. It writes both `index.html` and `share/index.html` from the same application modules. Keep the existing PDF reader, worker, writer, license files and encrypted project files under `share/`. Neither build step needs the original drawings or share key. Run all `test-*.mjs` files and serve the directory over HTTP for upload tests. The downloaded single HTML file still uses the remote PDF reader for preview. Direct report downloads and lossless-copy matching use the hosted assets.

## Use the app

### Move trim seams

In **Panels & 3D**, open **Building trim**, select ridge caps, opening casing, eave trim, rake trim or fascia, then set the stock length in feet and overlap in inches. Choose **Apply & move seams**. If trim is already installed, use **Move trim** on the model toolbar.

Drag along a trim run or move the strip at the bottom of the model. **All trim** moves the enabled types by the same distance. Choose **Matching type** to adjust just the selected type. Use the run list for narrow or overlapping faces. Gold dots mark the selected run’s joints, measured from the hollow marker. The cyan guide shows the selected run even when it passes behind the building. Actual joints remain on the 3D surfaces when you click **Done**. Nudge by ⅛ inch, type a shift, reset the selected scope or use Undo. Save the project to keep the layout.

Stock is counted separately for each run. The following piece covers the previous piece's lap. The exposed spacing is stock length minus overlap. One-piece runs remain unbroken. Check **Building trim** for the individual cuts and joint stations, or use the cut-list PDF. No offcut reuse, fabrication allowances or manufacturer-specific lap rules are assumed. Verify direction, minimum cuts and lap dimensions on site. The default lap is zero. Older app versions ignore trim offsets and overlap.

### Move roof and wall panels

In **Panels & 3D**, choose **Move panels**. Drag across a roof or a wall to shift that entire group, or pick **Roof** or **Walls** and drag the strip below the model. Drag on the background to orbit. Use the minus and plus controls for eighth-inch steps, or type the shift in inches. **Reset** restores the selected group’s original start. **Done** returns to inspection. Undo reverses one completed movement. Use **Save project** to keep the shifts.

The grid repeats every coverage width. Opposite, parallel roof slopes move in the same physical direction along the ridge. Each wall moves relative to its own start. Perimeters, openings and trim stay in place. The shift can create two partial edge strips and increase the blank count. The takeoff orders full-width stock for both strips. Check the edge widths, usable ribs and lap direction before cutting. Older versions of the app ignore the shifts.

[Open the customer app](https://weserfishley1985.github.io/Taylor-Panel-Lab/)

1. Start typing an address, choose an autocomplete result, and confirm the building on the aerial map.
2. Choose **Auto-outline** and click inside the roof. If you see a whole neighborhood, the first click zooms in. Check the yellow perimeter and roof lines. Select **Build 3D** for an automatic draft or **Use outline** for a guide. **Try again** discards the preview. The planner warns before replacing a sample or starting a project far from existing work. **Undo** restores the previous project.
3. Review the generated roof planes, or draw each plane manually if you selected a guide. New corners snap to nearby outline segments, outline corners, and existing plane geometry.
4. Click a roof line to highlight it immediately, then label it ridge, hip, valley, rake, eave, or flashing. Enter field-measured feet and inches when available.
5. Set the pitch and downslope direction for every plane. Shared edges are checked against both pitched plane equations before the 3D model is trusted.
6. Choose effective panel coverage and review estimated lengths and quantities.

For a typed starting point, choose **Build by dimensions** and enter the house width, depth, wall/eave height, and pitch. It creates a centered, editable gable-house template with two connected roof planes and labeled ridge, eaves, and rakes. You can then drag the points, type individual line measurements, relabel edges, and adjust each plane just like a traced roof.

Connected roof planes share their snapped vertices. Drag a corner, the diamond edge handle, or the center move handle to refine the roof while keeping adjoining geometry connected. With **Keep connected planes snapped** enabled, nearby vertices and vertices close to an adjoining edge become shared topology within the configurable 0.5–24 inch tolerance. Geometry edits then reconcile safe nonparallel shared-edge intersections, and corners shared by three or more planes are solved as one XYZ junction. The solver preserves entered pitch and eave elevation, limits automatic horizontal movement to six feet per pass, and leaves offset, oversized, rank-deficient, or invalid constraints highlighted by plane and edge name for manual review. Predictive snapping prioritizes shared roof points, roof edges/intersections, the outline, then optional 1-foot grid recommendations; the preview shows the landing point and Auto Snap can be temporarily bypassed with Alt.

Project-file version 5 restores the complete editable session: outlines, planes, generated-building footprint and wall height, stable object IDs, roof-line labels, pitch, panel/material settings, customer and quote information, map position, workflow step, selected geometry, panel visibility, and 3D camera. Version 2 through version 4 files remain readable and are upgraded when saved again.

The live takeoff displays combined ridge, hip, valley, rake, and eave lengths. The customer-report workflow uses those same live calculations for pricing and produces print-ready quote, material, panel-layout, and full-project report options. Reports may include five 3D perspectives with the calculated panel layout; choose Download PDF on the hosted app or Print report for a paper copy.

The primary 3D viewer uses WebGL. If a browser blocks WebGL, the planner automatically switches to an SVG compatibility 3D preview so the roof surfaces, walls, pitch-derived heights, and optional panel layout remain reviewable. Drag horizontally to rotate the compatibility view and scroll or pinch to zoom. It is a simplified inspection renderer and does not provide photorealistic shading or captured 3D report perspectives.

### Google satellite test

In the hosted planner select **Test Google Maps**, or [open the test directly](https://weserfishley1985.github.io/Taylor-Panel-Lab/?google-test=1). Follow the link to [Google's demo key setup](https://console.cloud.google.com/google/maps-hosted/tos) with a personal Google account. The [demo](https://developers.google.com/maps/documentation/javascript/demo-key) is for testing only, with daily limits. Paste the key into the test screen and select **Start satellite test**. Keep it out of saved files, chat and repository content.

Use Find or pan to a building. Click inside the roof and check the highlighted public footprint. **Build 3D** opens the estimated roof and walls in 3D. **Use outline** closes the test and opens the independently sourced guide in Plan. **Undo** restores the previous project. **End test** closes the map without adding a guide. Enter the key again for another session. Check [test terms and privacy](https://weserfishley1985.github.io/Taylor-Panel-Lab/maps-test.html#policy) for provider details. The default planner still works without a key. The offline HTML opens the hosted test separately.

### Aerial imagery and building outlines

Esri supplies address search and World Imagery. The planner checks for higher-detail imagery at zoom levels 20 and 21 and can enlarge the best available lower-resolution tile. Photo age, detail and alignment vary by location. **Google Maps satellite** opens the current map center in a separate tab via [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started). It requires no key and supplies no imagery or geometry to the planner.

Auto-outline uses recorded building footprints. For a US tile match it can also compare a second regional record against survey data and keep a better-supported overlapping outline. When a click lands between houses, try again near the roof center. It checks [OpenFreeMap](https://openfreemap.org/) and [Overture Maps](https://docs.overturemaps.org/attribution/#buildings) first. It can also check [Oregon DOGAMI / GEO](https://www.oregon.gov/dogami/pubs/pages/dds/p-sbfo-1.1.aspx), [USA Structures](https://catalog.data.gov/dataset/usa-structures), [Microsoft US Building Footprints](https://github.com/microsoft/USBuildingFootprints), and OpenStreetMap through Overpass. Map sources in the planner lists credits and licenses. The lookup requests a tile or a small area at your click. It does not send your project, blueprints, share key, customer information or measurements. As with other web requests, providers can see your IP address. Address suggestions and searches send your typed location to Esri.

### Building an editable 3D estimate

Find the building, select **Auto-outline** and click inside the roof. Review the footprint and the estimated pitch and eave height. Gold lines show ridges, blue lines show hips, pink lines show valleys, green lines show eaves and purple lines show rakes. Review both the estimated perimeter and any yellow guide still visible. Counted lines are unique segments between junctions. Choose **Build 3D** to create linked roof planes, walls and panel layouts. The app keeps the original tracing guide. Use **Plan** to check the edges and **Set pitch** to adjust each plane. **Undo** restores the previous project. Choose **Use outline** instead if you want to trace manually.

The planner fits simple connected roof forms to the footprint. Where usable Oregon lidar covers a building, it compares hipped ends, gables, a shed slope and a flat roof against the height readings. It estimates a common pitch and eave height for the connected form. It also tests individual wings and joined gables where the heights support them. Without usable elevation, sharp changes in independent public imagery can support a rectangular gable or a pattern of ridges, hips and valleys. Parallel shadows alone do not establish a multi-wing pattern. The fallback assumes a hip roof, 4/12 pitch and 10 ft eaves. The preview and project notes identify these assumptions. New automatic projects use 16-inch Versa-Span roof panels and light 16-inch board and batten walls.

The model uses the roof perimeter for the walls and assumes no separate overhang. It squares nearly perpendicular corners while preserving total plan area. A failed fit can retry with small map rounding errors removed. Check short returns when that happens. Check the preview for the largest corner adjustment. Aerial estimates can miss separate levels, dormers, mixed slopes, open porches, doors, windows and true wall setbacks. Detailed or irregular outlines that cannot form a closed model remain usable as guides. Inspect the roof and measure before ordering.

#### Suggested roof projections

After a match, the planner checks for attached rectangular roof sections along the mapped edges. **Cyan** highlights suggestions. Switch between **Original** and **With sections** to review the area and shape, then choose **Build 3D** or **Use outline** for the displayed version. Google satellite mode uses the same independent sources. The planner never reads pixels from Google Maps.

For this check the browser sends a small bounding box around the selected footprint to [Oregon DOGAMI lidar](https://www.oregon.gov/dogami/lidar/Pages/help.aspx) and the [Oregon Statewide Imagery Program](https://imagery.oregonexplorer.info/arcgis/rest/services/OSIP_2024/OSIP_2024_WM/ImageServer) in Oregon. OSIP imagery is provided by the Oregon Imagery Framework Implementation Team. Elsewhere in the contiguous US, or when the Oregon image is unavailable, the planner requests [NAIP imagery](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer) where available. Map services and data available from U.S. Geological Survey, National Geospatial Program. The app processes the height and photo data in memory. The saved project includes the accepted guide and its source label, plus any generated model.

This check needs a mapped building and usable coverage. It looks for a sustained step outward with a clear edge, typically at least 4 feet deep and 8 feet along the wall. Very large footprints, uniform offsets, small eaves, angled details and uncertain edges can stay unchanged. Survey dates, vegetation, shadows and similar-colored paving can all cause errors. One layer alone gives less certainty. The area shown is the horizontal footprint. Verify the suggested edges and measure the roof before ordering.

Mapped footprints can miss additions, overhangs, new buildings and courtyards. Check every corner and verify actual dimensions. When no reliable match is available, **Trace rectangle** lets you mark both ends of one edge and a point on the opposite edge. For complex roofs, use **Draw plane** directly. Accepted outlines are editable snap guides saved in the project. Only roof planes contribute to roof area, panel quantities, cut lists and 3D. Verify pitch and critical lengths before ordering.

## Important limitation

**Overhangs and roof trim:** In Label edges, click an exterior Eave or Rake and choose Add eave / rake overhang. Enter additional horizontal inches (up to 48); each use adds to the existing roof geometry. Collinear connected rake edges extend together. The operation preserves each pitched surface, updates the low-edge elevation reference as needed, retains fixed wall footprints, and rejects new junction conflicts. Undo reverses the addition. Roof area, panel layouts, and existing measurement reports use the extended geometry.

Open Trim parts & quantities to enable eave trim and fascia, choose face heights, color and stock length, and review linear feet and piece counts. Fascia covers labeled Eave and Rake edges. Stock pieces round up separately per edge without lap or offcut optimization. The 3D trim shows simple faces, not manufacturer bends or fastening details. Trim choices persist in project files. Dedicated trim-part quantities are not yet included in PDF/CSV materials or quote pricing.

**Click wall tools:** Use Draw wall · Plan, click two points, and confirm length and height. The preview follows the cursor and snaps within 14 screen pixels of existing wall endpoints. Use Attach wall and click near a wall endpoint in Plan or 3D to start an addition there. Choose Place door or Place window and click a wall in either view; the compact dialog pre-fills the position and lets you enter exact opening dimensions. Escape or Cancel wall tool exits placement. In 3D, drag rotates; a stationary click selects the wall. Free wall drawing uses Plan view; 3D supports attaching a new wall to an existing wall and placing openings.

**Walls, doors & windows:** Use the new button beside Add building section. Enter a standalone wall's start X/Y, length, direction, and height, or choose an existing wall endpoint as the starting point. Select any generated or standalone wall to add measured door/window openings using width, height, distance from wall start, and sill height. Openings cut the displayed surfaces and reduce net wall area. Ordered panels remain conservative full-height blanks with cutouts. Remove openings or standalone walls in the editor; Undo restores changes. Standalone walls appear on the map and in both 3D viewers. Project-file version 6 preserves walls and openings and reads versions 2–5. Endpoint attachment sets the initial position; later roof edits do not move or reshape these walls automatically. Walls do not automatically generate extension roofs or framing. Use **Building trim** to apply opening casing.

In **Wall panels**, search by profile or series. Choose a coverage, pan style where available, gauge and finish, or select **Custom profile & width**. The gauge starts as **Unspecified** on older projects. Set the maximum stock length and end allowance for the job. **View in 3D** turns on wall panels. The visibility switch only affects the model.

Use **Add building section** repeatedly to create Bedroom, Living room, Garage, Dining room, Den, Family room, Office, or Custom addition sections. Each has width, depth, wall/eave height, pitch, and X/Y placement measured in feet from the project origin. Each generates two editable gable roof planes and a saved rectangular wall footprint. Sections are building masses, not interior room partitions. Overlapping roof planes are not automatically trimmed into a combined roof; edit intersections before using a takeoff. Roof-point edits do not automatically reshape the stored wall footprint.

This application produces aerial estimates and editable templates, not surveys, structural calculations, code determinations, or fabrication approval. The typed house builder is a gable starter only; it does not design framing or certify wall, roof, or intersection dimensions. Automatic reconciliation first repairs only small, tolerance-bounded 2D gaps, then evaluates the mathematical pitched-plane intersections while preserving each plane’s entered pitch. It does not globally optimize arbitrary overlapping surfaces or silently alter protected measurements. Over-constrained, rank-deficient, oversized, or invalid junctions remain visibly flagged. Verify pitch and critical dimensions in the field and have the selected manufacturer or fabricator review the order before purchasing material.

## Project structure

- `dist/` — deployable static web application
- `test-geometry.mjs` — deterministic geometry and panel fixtures
- `BASELINE.md` — preserved Baseline 1.0 behavior and known limits
- `ROOF_PLANNER_ENGINEERING_STANDARD.md` — project engineering and release standard

## Local checks

```text
node --check dist/app.mjs
node --check dist/roof3d.mjs
node test-geometry.mjs
```

Serve `dist/` from an HTTP server for local browser testing. Direct `file:` loading is not supported because the application uses JavaScript modules.

## GitHub Pages

GitHub Pages publishes the root of the main branch of [Taylor Panel Lab](https://github.com/weserfishley1985/Taylor-Panel-Lab). Edit the modules in `dist/`, `reports/` and `shared-source/`, then run `node build-standalone.mjs` from this repository's root. Commit both generated pages with the sources. Preserve `.nojekyll` and all existing files under `share/`. The earlier planner and viewer URLs are maintained as aliases in the original repository. Keep those routes in place. The shared project's key belongs only in the link fragment, never in the repository.

## License

No open-source license has been granted. All rights are reserved unless the repository owner adds a license later.

## Import building plans (development)

Choose **Import building plans** and select a PDF, PNG, JPEG or WebP. The hosted planner reads PDFs in your browser using PDF.js 5.6.205 and OpenJPEG from this site. The downloaded HTML uses PDF.js 5.4.624 from cdnjs and support files from jsDelivr. These hosts receive library requests. The drawing bytes stay in the browser. Use a current browser with internet access to load the PDF reader. Images can be reviewed independently.

Review the building dimensions, roof form, direction, pitch and opening references. For an elevation, choose its exterior side, check the wall span and eave height, and mark the lower-left floor corner and opposite upper-right eave corner. The detector proposes rectangular openings in that view. Each opening can be edited, excluded or removed. Confirm the review before generating a building. The destination control can append to a clear area at the map center or start a new project. Undo restores the previous model.

The importer currently builds rectangular gable, single-slope and flat buildings. Unlabelled dimensions need review. Elevations must be straight-on for scaled opening measurements. Confirm rough openings, floor datum, revision marks, and panel product settings before ordering. The embedded recognition uses labelled dimensions and calibrated image geometry. It does not perform general OCR or establish cadastral registration. Walls linked to imported roof surfaces include their sloped or gable tops in 3D, net area and panel blank lengths. Imported geometry and source references reopen in the current project format. Keep the original PDF separately.

**Development checkpoint.** Base revision bd1479194cfa7eb5bbe3eb22e815e5703e0f7ad7, schema v6, tag overhang-trim-v2.2-2026-10-30. Restore that checkout to return to the previous release. Keep original v6 backups if using the older published app.


## Wall panel cut sheets

Under **Wall panels**, the live totals show panel count, longest cut, net siding and blank area. **Wall finishes & masonry** sets the siding and masonry on each wall. **Quantities by wall** lists order lengths, quantities and warnings. Select a wall name to go directly to its cut sheet. Click an installed wall panel or use **Wall panel cut sheets** to select a wall and strip. Each sheet shows its order blank, fitted top, opening cutouts and edge notches with dimensions from the installed lower-left corner. Strip numbering runs from the start of each wall, including positions that fall entirely inside an opening. Each printable packet covers up to 40 installed strips. The CSV carries opening and profile coordinates in inches.

**Match lengths within 1 inch** groups blanks on each individual wall or roof plane. The longest required blank in a group is at most one inch longer than the shortest, before rounding. Each group orders the longest blank rounded up to a whole inch. A blank within the stock limit stays within that limit. Strip locations, installed profiles and opening dimensions remain the field-cut reference. The order includes full-height blanks around openings and effective coverage width for partial edge strips.

Saving uses project format 14 with support for elevated dormer walls, sloped sides and gable peaks. Use the current planner to open new files. The planner reads project versions 2–13. Versions 2–12 open with the original siding assumptions. Rebuild from original plans to run the latest recognition, or set the finishes manually on an older project. Projects from versions 2–7 open with length matching off to preserve their estimates. New projects start with length matching on.

## Panel profiles and finishes

In **Panels & 3D**, use **Roof panels** to search profiles, change coverage and gauge, pick a pan style and preview a finish. Changes update the takeoff immediately. **View in 3D** turns on the roof panels and opens the model. Changing profiles keeps the current coverage if supported and sets the published maximum length if available. You can edit that length and the end allowance. Select **Custom profile & width** for a shop profile or a different coverage. **Product details & drawings** contains the sample photo, specifications and manufacturer links.

The **Wall panels** section uses the same controls with its own catalog and independent settings. Changes update the wall takeoff immediately. Choosing a reference-only entry shows the drawing without changing the installed panels. **Inspect surface** centers the camera on the roof or wall you click. **Full model** restores the overall view. Save the project to retain the selections for both surfaces.

The library uses the manufacturer's [product catalog](https://taylormetal.com/products/), [Contour Collection](https://taylormetal.com/wp-content/uploads/2025/06/ContourBrochure-06.23.25.pdf), and [color charts](https://taylormetal.com/colors-and-finishes/). The 3D mesh approximates the exposed shape at profile scale. Drawings linked from each entry cover lapping and exact bend details. Entries awaiting a verified section are available as references. Stretch-out requires a product-specific fabrication value. Display colors approximate the ArmorTech and standard Kynar charts. Product, gauge and branch determine actual availability.
