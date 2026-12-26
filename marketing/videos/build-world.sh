#!/bin/sh
# Bundles the 3D room for the security-camera films. Needs three and esbuild: THREE_DIR=<folder whose node_modules has both>
NODE_PATH="$THREE_DIR/node_modules" "$THREE_DIR/node_modules/.bin/esbuild" looks/world.src.js --bundle --outfile=build/world.js --log-level=error
