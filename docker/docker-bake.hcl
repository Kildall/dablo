variable "REGISTRY" {
  default = "localhost:5000"
}

variable "REGISTRY_PREFIX" {
  default = "dablo"
}

variable "TAG" {
  default = "latest"
}

variable "PLATFORM" {
  default = ""
}

variable "CARGO_BUILD_JOBS" {
  default = ""
}

group "default" {
  targets = ["api", "events", "autumn", "january", "gifbox", "crond", "pushd", "voice-ingress"]
}

target "_common" {
  context    = "./server"
  dockerfile = "../docker/server.Dockerfile"
  platforms  = PLATFORM != "" ? [PLATFORM] : []
  args = {
    CARGO_BUILD_JOBS = CARGO_BUILD_JOBS
  }
}

target "api" {
  inherits = ["_common"]
  target   = "api"
  tags     = ["${REGISTRY}/${REGISTRY_PREFIX}-api:${TAG}"]
}

target "events" {
  inherits = ["_common"]
  target   = "events"
  tags     = ["${REGISTRY}/${REGISTRY_PREFIX}-events:${TAG}"]
}

target "autumn" {
  inherits = ["_common"]
  target   = "autumn"
  tags     = ["${REGISTRY}/${REGISTRY_PREFIX}-autumn:${TAG}"]
}

target "january" {
  inherits = ["_common"]
  target   = "january"
  tags     = ["${REGISTRY}/${REGISTRY_PREFIX}-january:${TAG}"]
}

target "gifbox" {
  inherits = ["_common"]
  target   = "gifbox"
  tags     = ["${REGISTRY}/${REGISTRY_PREFIX}-gifbox:${TAG}"]
}

target "crond" {
  inherits = ["_common"]
  target   = "crond"
  tags     = ["${REGISTRY}/${REGISTRY_PREFIX}-crond:${TAG}"]
}

target "pushd" {
  inherits = ["_common"]
  target   = "pushd"
  tags     = ["${REGISTRY}/${REGISTRY_PREFIX}-pushd:${TAG}"]
}

target "voice-ingress" {
  inherits = ["_common"]
  target   = "voice-ingress"
  tags     = ["${REGISTRY}/${REGISTRY_PREFIX}-voice-ingress:${TAG}"]
}
