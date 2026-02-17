variable "REGISTRY" {
  default = "registry.kildall.ar/dablo"
}

variable "TAG" {
  default = "latest"
}

variable "PLATFORM" {
  default = "linux/arm64"
}

group "default" {
  targets = ["api", "events", "autumn", "january", "gifbox", "crond", "pushd", "voice-ingress"]
}

target "_common" {
  context    = "./server"
  dockerfile = "Dockerfile"
  platforms  = [PLATFORM]
}

target "api" {
  inherits = ["_common"]
  target   = "api"
  tags     = ["${REGISTRY}/api:${TAG}"]
}

target "events" {
  inherits = ["_common"]
  target   = "events"
  tags     = ["${REGISTRY}/events:${TAG}"]
}

target "autumn" {
  inherits = ["_common"]
  target   = "autumn"
  tags     = ["${REGISTRY}/autumn:${TAG}"]
}

target "january" {
  inherits = ["_common"]
  target   = "january"
  tags     = ["${REGISTRY}/january:${TAG}"]
}

target "gifbox" {
  inherits = ["_common"]
  target   = "gifbox"
  tags     = ["${REGISTRY}/gifbox:${TAG}"]
}

target "crond" {
  inherits = ["_common"]
  target   = "crond"
  tags     = ["${REGISTRY}/crond:${TAG}"]
}

target "pushd" {
  inherits = ["_common"]
  target   = "pushd"
  tags     = ["${REGISTRY}/pushd:${TAG}"]
}

target "voice-ingress" {
  inherits = ["_common"]
  target   = "voice-ingress"
  tags     = ["${REGISTRY}/voice-ingress:${TAG}"]
}
