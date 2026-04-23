#!/bin/bash
# Run this script from inside the Payment Simulator folder to create
# the GitHub repo and push all files.
#
# Prerequisites: git and gh (GitHub CLI) installed and authenticated.
#   brew install gh        (macOS)
#   gh auth login          (one-time setup)

set -e

echo "🔧 Initializing git repo..."
git init
git add .
git commit -m "Initial commit — Payment Simulator

Interactive payment gateway simulator with card payments, wallets,
bank transfers, refunds, chargebacks, and 3D Secure flows."

echo ""
echo "🚀 Creating GitHub repo..."
gh repo create payment-simulator --public --source=. --remote=origin --push

echo ""
echo "✅ Done! Your repo is live at:"
echo "   https://github.com/$(gh api user --jq .login)/payment-simulator"
