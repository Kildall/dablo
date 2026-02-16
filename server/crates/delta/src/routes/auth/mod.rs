use revolt_rocket_okapi::revolt_okapi::openapi3::OpenApi;
use rocket::Route;

pub mod create_account;

pub fn routes() -> (Vec<Route>, OpenApi) {
    openapi_get_routes_spec![create_account::create_account]
}
