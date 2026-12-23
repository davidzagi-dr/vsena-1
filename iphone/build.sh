#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p App/Assets.xcassets/AppIcon.appiconset
echo '{"info":{"author":"xcode","version":1}}' > App/Assets.xcassets/Contents.json
echo '{"images":[{"filename":"Icon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}' > App/Assets.xcassets/AppIcon.appiconset/Contents.json
swift icon.swift
xcodegen generate
