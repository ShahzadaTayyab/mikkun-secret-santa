-- Only these functions are callable from the browser (publishable key = role anon).
-- Everything else, including every table and app_private.*, is unreachable.

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema app_private from public, anon, authenticated;
revoke usage on schema app_private from anon, authenticated;

grant execute on function
  public.ping(),
  public.get_public_state(text),
  public.join(text, uuid, text),
  public.login(text, uuid, text),
  public.logout(text),
  public.get_me(text),
  public.get_my_wishlist(text),
  public.save_wishlist_item(text, uuid, text, integer, integer),
  public.delete_wishlist_item(text, uuid),
  public.mark_wishlist_done(text),
  public.finish_deal(text, uuid, numeric),
  public.open_my_box(text),
  public.get_my_person(text),
  public.mark_bought(text, boolean),
  public.ask_question(text, text, text),
  public.get_my_hints(text),
  public.get_questions_for_me(text),
  public.answer_question(text, uuid, text, text),
  public.board_add_my_pair(text),
  public.get_board(text),
  public.submit_guess(text, uuid),
  public.submit_forgive_vote(text, boolean),
  public.admin_overview(text),
  public.admin_set_stage(text, text),
  public.admin_update_event(text, integer, timestamptz, timestamptz, timestamptz, text),
  public.admin_add_person(text, text),
  public.admin_remove_person(text, uuid),
  public.admin_reset_pin(text, uuid),
  public.admin_add_exclusion(text, uuid, uuid, text),
  public.admin_remove_exclusion(text, uuid, uuid),
  public.admin_run_draw(text),
  public.admin_view_matches(text, text),
  public.admin_tv_reveal(text, integer),
  public.admin_forgive_results(text),
  public.admin_wipe_all(text, text)
to anon, authenticated;
