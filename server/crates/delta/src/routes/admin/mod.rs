use revolt_rocket_okapi::revolt_okapi::openapi3::OpenApi;
use rocket::Route;

mod invite_create;

pub fn routes() -> (Vec<Route>, OpenApi) {
    openapi_get_routes_spec![invite_create::create_registration_invite]
}
