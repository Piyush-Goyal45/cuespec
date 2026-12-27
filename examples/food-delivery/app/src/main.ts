// Forkful's entry point: the list of screens and the frame they render in.

import './styles.css';
import * as admin from './pages/admin';
import * as courier from './pages/courier';
import * as customer from './pages/customer';
import * as pub from './pages/public';
import * as restaurant from './pages/restaurant';
import { h } from './ui/dom';
import { currentUser, footer, header, playgroundBar, tourOnFirstVisit } from './ui/layout';
import { route, startRouter } from './ui/router';

route('/', pub.home);
route('/signup', pub.signUp);
route('/login', pub.signIn);
route('/check-email', pub.checkEmail);
route('/verify', pub.verify);
route('/inbox', pub.inbox);
route('/notifications', pub.notices);
route('/terms', pub.terms);

route('/r/:slug', customer.restaurantPage);
route('/checkout', customer.checkout);
route('/orders', customer.myOrders);
route('/orders/confirmation', customer.confirmation);
route('/orders/:number', customer.myOrder);

route('/partner', restaurant.partner);
route('/restaurant', restaurant.restaurantHome);
route('/restaurant/menu', restaurant.menu);
route('/restaurant/menu/new', restaurant.addDish);
route('/restaurant/orders', restaurant.orders);
route('/restaurant/orders/:number', restaurant.restaurantOrder);

route('/admin/partners', admin.partners);
route('/admin/partners/:id', admin.partner);
route('/admin/customers', admin.customers);
route('/admin/couriers', admin.couriers);

route('/courier/join', courier.join);
route('/courier', courier.courierHome);

const app = document.getElementById('app')!;
let renderId = 0;

startRouter(async (screen, params, query) => {
  const id = (renderId += 1);
  const [me, content] = await Promise.all([currentUser(), Promise.resolve(screen(params, query))]);
  if (id !== renderId) return; // a newer navigation won
  app.replaceChildren(playgroundBar() ?? '', header(me), h('main', {}, content), footer());
  window.scrollTo(0, 0);
});
tourOnFirstVisit();
