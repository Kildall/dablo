use revolt_rocket_okapi::revolt_okapi::openapi3::OpenApi;
use rocket::Route;

mod invite_create;
mod invite_delete;
mod invite_list;

pub fn routes() -> (Vec<Route>, OpenApi) {
    openapi_get_routes_spec![
        invite_create::create_registration_invite,
        invite_delete::delete_registration_invite,
        invite_list::list_registration_invites
    ]
}
