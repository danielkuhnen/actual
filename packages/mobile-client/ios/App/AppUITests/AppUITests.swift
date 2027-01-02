import XCTest

final class AppUITests: XCTestCase {

    // Launches the app and waits for the first screen of the web app to
    // render, which fails if the native shell or the web bundle does not start.
    // Fiwell: the app starts connected to the Fiwell server, so the first
    // screen is the Auth0 login page opened inside the app ("Continue", or
    // "Continuar" in Portuguese), the server's sign-in page, or the server
    // screen when it is unreachable.
    func testAppLoads() {
        let app = XCUIApplication()
        app.launch()

        let firstScreenButtons = [
            "Continue", "Continuar", "Sign in", "Sign in with OpenID",
            "Connect", "Start budgeting",
        ]
        let firstScreenButton = app.webViews.buttons
            .matching(NSPredicate(format: "label IN %@", firstScreenButtons))
            .firstMatch

        XCTAssertTrue(
            firstScreenButton.waitForExistence(timeout: 120),
            "The first screen did not appear"
        )
    }

}
