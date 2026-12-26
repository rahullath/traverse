-- Legacy finance, nutrition and wallet functions (from modules traverse no
-- longer uses) ran with owner rights and could be called by anyone, signed in
-- or not. Nothing in the app calls them. Take that away.
-- create_user_profile_and_wallet stays as the sign-up trigger: triggers don't
-- need EXECUTE, and it runs as its owner. delete_my_account is kept as is.
revoke execute on function public.auto_categorize_expense(text, text, numeric) from public, anon, authenticated;
revoke execute on function public.calculate_recipe_nutrition(uuid) from public, anon, authenticated;
revoke execute on function public.calculate_spending_stats(uuid, date, date) from public, anon, authenticated;
revoke execute on function public.convert_currency(numeric, text, text, date) from public, anon, authenticated;
revoke execute on function public.create_user_profile_and_wallet() from public, anon, authenticated;
revoke execute on function public.generate_simulated_wallet_address() from public, anon, authenticated;
revoke execute on function public.get_daily_nutrition_summary(uuid, date) from public, anon, authenticated;
revoke execute on function public.get_user_primary_currency(uuid) from public, anon, authenticated;
revoke execute on function public.initialize_user_wallet_and_tokens(uuid) from public, anon, authenticated;
