#!/bin/bash

# Society0 Custom Image Builder
# Builds the custom Python environment for microsandbox

set -e

# Configuration
IMAGE_NAME="society0/python"
IMAGE_TAG="latest"
DOCKERFILE_PATH="Dockerfile.society0-python"
BUILD_CONTEXT="."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if Docker is running
check_docker() {
    log_info "Checking Docker availability..."
    if ! docker info >/dev/null 2>&1; then
        log_error "Docker is not running or not accessible"
        exit 1
    fi
    log_success "Docker is available"
}

# Check if base image exists
check_base_image() {
    log_info "Checking base image availability..."
    # if ! docker image inspect microsandbox/python >/dev/null 2>&1; then
    #     log_warning "Base image microsandbox/python not found locally"
    #     log_info "Pulling base image..."
    #     # docker pull microsandbox/python
    #     log_success "Base image pulled successfully"
    # else
    #     log_success "Base image microsandbox/python found"
    # fi
}

# build_image() 修改后的函数
build_image() {
    log_info "Building custom image: ${IMAGE_NAME}:${IMAGE_TAG}"
    log_info "Using Dockerfile: ${DOCKERFILE_PATH}"

    # Check if no-cache mode is enabled
    local NO_CACHE_FLAG=""
    if [ "${NO_CACHE:-false}" = "true" ]; then
        NO_CACHE_FLAG="--no-cache"
        log_info "Building without cache..."
    fi

    # Check proxy configuration
    local PROXY_ARGS=""
    if [ "${DISABLE_PROXY:-false}" = "true" ]; then
        PROXY_ARGS="--build-arg HTTP_PROXY= --build-arg HTTPS_PROXY= --build-arg NO_PROXY="
        log_info "Building with disabled proxy..."
    elif [ "${SMART_PROXY:-false}" = "true" ]; then
        # Smart mode: Use proxy for GitHub/international resources, but not for domestic sources
        PROXY_ARGS="--build-arg HTTP_PROXY=\"${HTTP_PROXY}\" --build-arg HTTPS_PROXY=\"${HTTPS_PROXY}\" --build-arg NO_PROXY=mirrors.aliyun.com,debian.org,aliyun.com"
        log_info "Building with smart proxy configuration (proxy for international, direct for domestic)..."
    else
        PROXY_ARGS="--build-arg HTTP_PROXY=\"${HTTP_PROXY}\" --build-arg HTTPS_PROXY=\"${HTTPS_PROXY}\" --build-arg NO_PROXY=\"${NO_PROXY}\""
    fi

    # === 在这里添加 --build-arg 参数 ===
    # 这些参数会读取你宿主机的环境变量 (如 HTTP_PROXY)
    # 并将它们传递给 Dockerfile 中的 ARG 指令
    docker build \
        ${PROXY_ARGS} \
        -f "${DOCKERFILE_PATH}" \
        -t "${IMAGE_NAME}:${IMAGE_TAG}" \
        --progress=plain \
        ${NO_CACHE_FLAG} \
        "${BUILD_CONTEXT}"

    if [ $? -eq 0 ]; then
        log_success "Image built successfully: ${IMAGE_NAME}:${IMAGE_TAG}"
    else
        log_error "Image build failed"
        exit 1
    fi
}

# Test the built image
test_image() {
    log_info "Testing the built image..."

    # Test basic Python functionality
    log_info "Testing basic Python functionality..."
    docker run --rm "${IMAGE_NAME}:${IMAGE_TAG}" python -c "print('✅ Python works')"

    # Test package imports
    log_info "Testing package imports..."
    docker run --rm "${IMAGE_NAME}:${IMAGE_TAG}" python -c "
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import scipy
import bs4
import requests
print('✅ All packages imported successfully')
print(f'NumPy: {np.__version__}')
print(f'Pandas: {pd.__version__}')
print(f'Requests: {requests.__version__}')
"

    # Test pip functionality
    log_info "Testing pip functionality..."
    docker run --rm "${IMAGE_NAME}:${IMAGE_TAG}" pip --version

    log_success "Image testing completed successfully"
}

# Show image information
show_image_info() {
    log_info "Image information:"
    docker image inspect "${IMAGE_NAME}:${IMAGE_TAG}" --format "
Image: {{.RepoTags}}
Size: {{.Size}} bytes
Created: {{.Created}}
Architecture: {{.Architecture}}
OS: {{.Os}}
"

    log_info "Image layers:"
    docker history "${IMAGE_NAME}:${IMAGE_TAG}" --format "table {{.CreatedBy}}\t{{.Size}}"
}

# Cleanup old images (optional)
cleanup_old_images() {
    log_info "Cleaning up old images..."
    docker image prune -f
    log_success "Cleanup completed"
}

# Main execution
main() {
    log_info "Starting Society0 custom image build process..."

    # Enable smart proxy mode by default for better network compatibility
    if [ "${SMART_PROXY:-false}" != "true" ] && [ "${DISABLE_PROXY:-false}" != "true" ]; then
        SMART_PROXY=true
        log_info "Smart proxy mode enabled by default (optimal for mixed network environments)"
    fi

    # Check prerequisites
    check_docker
# check_base_image

    # Build and test
    build_image
    test_image

    # Show information
    show_image_info

    # Optional cleanup
    if [ "${CLEANUP:-false}" = "true" ]; then
        cleanup_old_images
    fi

    log_success "Custom image build process completed!"
    log_info "Image ready: ${IMAGE_NAME}:${IMAGE_TAG}"
    log_info ""
    log_info "To use this image with microsandbox:"
    log_info "  - Update your sandbox configuration to use image: '${IMAGE_NAME}:${IMAGE_TAG}'"
    log_info "  - Or specify it when creating a sandbox programmatically"
    log_info ""
    log_info "Build options:"
    log_info "  - Default: Smart proxy mode (mixed network optimization)"
    log_info "  - 'no-cache': Force rebuild without cache"
    log_info "  - 'no-proxy': Build with completely disabled proxy"
    log_info "  - 'smart': Explicit smart proxy mode (same as default)"
    log_info "  - 'stable': Use official Debian sources (avoid mirror sync issues)"
}

# Handle command line arguments
case "${1:-}" in
    "test")
        log_info "Running image test only..."
        test_image
        ;;
    "info")
        log_info "Showing image information..."
        show_image_info
        ;;
    "clean")
        log_info "Cleaning up old images..."
        cleanup_old_images
        ;;
    "no-cache")
        log_info "Building without cache..."
        NO_CACHE=true main
        ;;
    "no-proxy")
        log_info "Building with disabled proxy for all steps..."
        DISABLE_PROXY=true NO_CACHE=true main
        ;;
    "smart")
        log_info "Building with smart proxy configuration..."
        SMART_PROXY=true NO_CACHE=true main
        ;;
    "stable")
        log_info "Building with stable configuration (official sources)..."
        DOCKERFILE_PATH="Dockerfile.society0-python-stable" NO_CACHE=true main
        ;;
    *)
        main
        ;;
esac
