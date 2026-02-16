use revolt_rocket_okapi::revolt_okapi::openapi3::OpenApi;
use rocket::Route;

pub mod create_account;

pub fn routes() -> (Vec<Route>, OpenApi) {
    openapi_get_routes_spec![create_account::create_account]
}

/// Returns authifier's account routes with `create_account` removed,
/// since we override it with our own handler that validates registration invites.
pub fn authifier_account_routes_filtered() -> (Vec<Route>, OpenApi) {
    let (routes, openapi) = rocket_authifier::routes::account::routes();
    let filtered = routes
        .into_iter()
        .filter(|r| r.name.as_deref() != Some("create_account"))
        .collect();
    (filtered, openapi)
}
