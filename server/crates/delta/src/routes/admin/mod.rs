use revolt_rocket_okapi::revolt_okapi::openapi3::OpenApi;
use rocket::Route;

mod invite_create;
mod invite_list;
mod invite_revoke;
mod types;

#[cfg(test)]
mod tests;

pub fn routes() -> (Vec<Route>, OpenApi) {
    openapi_get_routes_spec![
        invite_create::create_registration_invite,
        invite_list::list_registration_invites,
        invite_revoke::revoke_registration_invite
    ]
}
